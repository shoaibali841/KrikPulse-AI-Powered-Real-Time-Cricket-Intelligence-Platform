import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { SignJWT } from 'jose';
import request from 'supertest';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../apps/api/src/app.js';
import {
  authenticate,
  authorize,
  createAuthRouter,
  createTokens,
  provisionAdmin,
} from '../../apps/api/src/auth.js';
import { createAuthLimiter } from '../../apps/api/src/rate-limit.js';
import {
  parseApiEnv,
  parseAuthEnv,
  parseTestDatabaseEnv,
} from '../../packages/config/src/index.js';
import { createDatabase } from '../../packages/database/src/index.js';
import { authResponseSchema } from '../../packages/contracts/src/index.js';
import { createLogger } from '../../packages/logger/src/index.js';

if (existsSync('.env')) loadEnvFile('.env');
const databaseConfig = parseTestDatabaseEnv(process.env);
const db = createDatabase(databaseConfig);
const run = randomUUID();
const domain = `${run}.example.test`;
const password = 'Isolated test password!';
const config = parseAuthEnv({
  ...process.env,
  JWT_SECRET: randomBytes(32).toString('hex'),
  PASSWORD_HASH_COST: '10',
  AUTH_RATE_MAX: '1000',
});
const tokens = createTokens(config);
const lines: string[] = [];
const logger = createLogger('auth-test', (line) => lines.push(line));
const limiter = createAuthLimiter(config, () => {});
let app: ReturnType<typeof createApp>;
let nextUser = 0;
const userInput = () => ({ name: 'Test fan', email: `fan${++nextUser}@${domain}`, password });
async function signup() {
  const input = userInput();
  const response = await request(app).post('/api/auth/signup').send(input).expect(201);
  return { input, ...authResponseSchema.parse(response.body) };
}

beforeAll(async () => {
  await db.$connect();
  await limiter.redis.connect();
  const router = await createAuthRouter(db, config, limiter.middleware);
  // Only this test app exposes these routes. The server never mounts them.
  router.get('/test/fan', authenticate(db, tokens), authorize('fan', 'admin'), (_req, res) =>
    res.sendStatus(204),
  );
  router.post('/test/admin', authenticate(db, tokens), authorize('admin'), (_req, res) =>
    res.sendStatus(204),
  );
  router.get('/test/no-context', authorize('admin'), (_req, res) => res.sendStatus(204));
  app = createApp(parseApiEnv({ NODE_ENV: 'test' }), logger, router);
}, 30000);
afterAll(async () => {
  // Delete only this run's fixtures in the validated isolated database; no reset/truncate.
  await db.user.deleteMany({ where: { email: { endsWith: `@${domain}` } } });
  if (limiter.redis.isOpen) limiter.redis.destroy();
  await db.$disconnect();
});

describe('PostgreSQL authentication HTTP integration', () => {
  it('applied the versioned migration and created real constraints', async () => {
    const migrations = await db.$queryRaw<
      Array<{ migration_name: string }>
    >`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL`;
    expect(migrations.some((row) => row.migration_name === '202612230001_auth')).toBe(true);
    const columns = await db.$queryRaw<
      Array<{ column_name: string }>
    >`SELECT column_name FROM information_schema.columns WHERE table_name = 'User'`;
    expect(columns.map((row) => row.column_name)).toEqual(
      expect.arrayContaining(['id', 'passwordHash', 'role', 'createdAt', 'updatedAt']),
    );
  });
  it('persists a normalized signup, bcrypt hash and fan role, with safe response', async () => {
    const input = userInput();
    const response = await request(app)
      .post('/api/auth/signup')
      .send({ ...input, email: ` ${input.email.toUpperCase()} ` })
      .expect(201);
    const result = authResponseSchema.parse(response.body);
    const saved = await db.user.findUniqueOrThrow({ where: { id: result.user.id } });
    expect(result.user).toEqual({
      id: saved.id,
      name: input.name,
      email: input.email,
      role: 'fan',
    });
    expect(saved.passwordHash).not.toBe(password);
    expect(await bcrypt.compare(password, saved.passwordHash)).toBe(true);
    expect(bcrypt.getRounds(saved.passwordHash)).toBe(10);
    expect(saved.createdAt).toBeInstanceOf(Date);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
    const secondConnection = createDatabase(databaseConfig);
    try {
      expect(await secondConnection.user.count({ where: { id: saved.id } })).toBe(1);
    } finally {
      await secondConnection.$disconnect();
    }
  });
  it('enforces database uniqueness and defaults the role when omitted', async () => {
    const input = userInput();
    const data = {
      name: input.name,
      email: input.email,
      passwordHash: await bcrypt.hash(password, 10),
    };
    expect((await db.user.create({ data })).role).toBe('fan');
    await expect(db.user.create({ data })).rejects.toMatchObject({ code: 'P2002' });
  });
  it.each([
    { email: 'bad' },
    { name: '' },
    { password: 'short' },
    { password: 'é'.repeat(37) },
    { role: 'admin' },
  ])('rejects invalid signup and escalation %j', async (change) => {
    await request(app)
      .post('/api/auth/signup')
      .send({ ...userInput(), ...change })
      .expect(400);
  });
  it('handles sequential and concurrent duplicate signup safely', async () => {
    const input = userInput();
    const responses = await Promise.all([
      request(app).post('/api/auth/signup').send(input),
      request(app).post('/api/auth/signup').send(input),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    await request(app).post('/api/auth/signup').send(input).expect(409);
    expect(await db.user.count({ where: { email: input.email } })).toBe(1);
  });
  it('logs in with normalized email and returns a verifiable bearer token', async () => {
    const { input, user } = await signup();
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: input.email.toUpperCase(), password })
      .expect(200);
    const result = authResponseSchema.parse(response.body);
    expect(result.user).toEqual(user);
    expect(await tokens.verify(result.token)).toBe(user.id);
    await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${result.token}`)
      .expect(200, user);
  });
  it('uses the same credential error for wrong password and unknown user', async () => {
    const { input } = await signup();
    const wrong = await request(app)
      .post('/api/auth/login')
      .send({ email: input.email, password: 'Wrong password test!' })
      .expect(401);
    const unknown = await request(app)
      .post('/api/auth/login')
      .send({ email: userInput().email, password })
      .expect(401);
    expect(wrong.body.error.code).toBe(unknown.body.error.code);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
    await request(app).post('/api/auth/login').send({ email: 'invalid' }).expect(400);
  });
  it.each(['', 'Basic abc', 'Bearer bad', 'Bearer one two'])(
    'denies invalid Authorization header %j',
    async (header) => {
      await request(app).get('/api/auth/me').set('Authorization', header).expect(401);
    },
  );
  it('rejects tampered tokens', async () => {
    const { token } = await signup();
    const parts = token.split('.');
    parts[1] = Buffer.from(JSON.stringify({ sub: randomUUID() })).toString('base64url');
    await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${parts.join('.')}`)
      .expect(401);
  });
  it.each(['expired', 'issuer', 'audience', 'algorithm', 'subject', 'missing-exp'])(
    'rejects JWT with invalid %s',
    async (kind) => {
      const jwt = new SignJWT({})
        .setProtectedHeader({ alg: kind === 'algorithm' ? 'HS384' : 'HS256', typ: 'JWT' })
        .setSubject(kind === 'subject' ? 'not-a-uuid' : randomUUID())
        .setIssuedAt()
        .setIssuer(kind === 'issuer' ? 'wrong' : config.JWT_ISSUER)
        .setAudience(kind === 'audience' ? 'wrong' : config.JWT_AUDIENCE);
      if (kind !== 'missing-exp')
        jwt.setExpirationTime(Math.floor(Date.now() / 1000) + (kind === 'expired' ? -10 : 60));
      const token = await jwt.sign(Buffer.from(config.JWT_SECRET, 'hex'));
      await expect(tokens.verify(token)).rejects.toThrow();
      await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
    },
  );
  it('enforces fan/admin roles and immediately honors database role changes', async () => {
    const { token, user } = await signup();
    await request(app).get('/test/fan').set('Authorization', `Bearer ${token}`).expect(204);
    await request(app).post('/test/admin').set('Authorization', `Bearer ${token}`).expect(403);
    await request(app).post('/test/admin').expect(401);
    await request(app).get('/test/no-context').expect(401);
    await db.user.update({ where: { id: user.id }, data: { role: 'admin' } });
    await request(app).post('/test/admin').set('Authorization', `Bearer ${token}`).expect(204);
    await db.user.update({ where: { id: user.id }, data: { role: 'fan' } });
    await request(app).post('/test/admin').set('Authorization', `Bearer ${token}`).expect(403);
    await db.user.delete({ where: { id: user.id } });
    await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
  });
  it('provisions admins idempotently without overwriting passwords or promoting fans', async () => {
    const input = userInput();
    expect(await provisionAdmin(db, input, 10)).toBe('created');
    const original = await db.user.findUniqueOrThrow({ where: { email: input.email } });
    expect(original.role).toBe('admin');
    expect(await provisionAdmin(db, { ...input, password: 'Different password!' }, 10)).toBe(
      'unchanged',
    );
    expect((await db.user.findUniqueOrThrow({ where: { email: input.email } })).passwordHash).toBe(
      original.passwordHash,
    );
    const { input: fan } = await signup();
    await expect(provisionAdmin(db, fan, 10)).rejects.toThrow('cannot be promoted');
    await expect(provisionAdmin(db, {}, 10)).rejects.toThrow('Invalid admin provisioning inputs');
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: input.email, password })
      .expect(200);
    await request(app)
      .post('/test/admin')
      .set('Authorization', `Bearer ${authResponseSchema.parse(response.body).token}`)
      .expect(204);
  });
  it('does not disclose passwords, hashes or bearer tokens in logs', async () => {
    const { token } = await signup();
    expect(lines.join()).not.toContain(password);
    expect(lines.join()).not.toContain(token);
    expect(lines.join()).not.toContain('passwordHash');
  });
  it('keeps the exact public health contract', async () => {
    await request(app).get('/api/health').expect(200, { status: 'ok' });
  });
  it('rate limits across instances, ignores spoofed forwarded IPs and fails closed on Redis loss', async () => {
    const limitedConfig = {
      ...config,
      JWT_SECRET: randomBytes(32).toString('hex'),
      AUTH_RATE_MAX: 2,
    };
    const first = createAuthLimiter(limitedConfig, () => {});
    const second = createAuthLimiter(limitedConfig, () => {});
    try {
      await Promise.all([first.redis.connect(), second.redis.connect()]);
      const makeApp = (limit: typeof first) => {
        const router = Router();
        router.post('/limited', limit.middleware, (_req, res) => res.sendStatus(204));
        return createApp(parseApiEnv({ NODE_ENV: 'test' }), logger, router);
      };
      await request(makeApp(first)).post('/limited').expect(204);
      await request(makeApp(second))
        .post('/limited')
        .set('X-Forwarded-For', '203.0.113.1')
        .expect(204);
      const rejected = await request(makeApp(first))
        .post('/limited')
        .set('X-Forwarded-For', '203.0.113.2')
        .expect(429);
      expect(rejected.headers['retry-after']).toBe(String(config.AUTH_RATE_WINDOW_SECONDS));
      first.redis.destroy();
      await request(makeApp(first)).post('/limited').expect(503);
      await request(makeApp(first)).get('/api/health').expect(200, { status: 'ok' });
    } finally {
      if (first.redis.isOpen) first.redis.destroy();
      if (second.redis.isOpen) second.redis.destroy();
    }
  });
});
