import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { Router, type RequestHandler } from 'express';
import {
  AUTH_PATHS,
  signupRequestSchema,
  loginRequestSchema,
  publicUserSchema,
  type PublicUser,
  type Role,
} from '@krikpulse/contracts';
import type { AuthEnv } from '@krikpulse/config';
import { Prisma, type PrismaClient } from '@krikpulse/database';
import { HttpError } from './errors.js';

export function publicUser(user: PublicUser): PublicUser {
  return publicUserSchema.parse({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  });
}
export function createTokens(config: AuthEnv) {
  const key = Buffer.from(config.JWT_SECRET, 'hex');
  return {
    async issue(id: string) {
      return new SignJWT({})
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setSubject(id)
        .setIssuer(config.JWT_ISSUER)
        .setAudience(config.JWT_AUDIENCE)
        .setIssuedAt()
        .setExpirationTime(Math.floor(Date.now() / 1000) + config.JWT_TTL_SECONDS)
        .sign(key);
    },
    async verify(token: string) {
      const { payload } = await jwtVerify(token, key, {
        algorithms: ['HS256'],
        typ: 'JWT',
        issuer: config.JWT_ISSUER,
        audience: config.JWT_AUDIENCE,
        requiredClaims: ['sub', 'exp', 'iat'],
        maxTokenAge: config.JWT_TTL_SECONDS,
      });
      const id = publicUserSchema.shape.id.safeParse(payload.sub);
      if (!id.success) throw new Error('Invalid subject');
      return id.data;
    },
  };
}
export type Tokens = ReturnType<typeof createTokens>;
export function authenticate(db: PrismaClient, tokens: Tokens): RequestHandler {
  return async (req, _res, next) => {
    const match = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization ?? '');
    if (!match?.[1]) throw new HttpError(401, 'UNAUTHORIZED', 'Authentication required');
    let id: string;
    try {
      id = await tokens.verify(match[1]);
    } catch {
      throw new HttpError(401, 'UNAUTHORIZED', 'Invalid or expired token');
    }
    const user = await db.user.findUnique({ where: { id } });
    if (!user) throw new HttpError(401, 'UNAUTHORIZED', 'Invalid or expired token');
    req.auth = publicUser(user);
    next();
  };
}
export function authorize(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) throw new HttpError(401, 'UNAUTHORIZED', 'Authentication required');
    if (!roles.includes(req.auth.role))
      throw new HttpError(403, 'FORBIDDEN', 'Insufficient permissions');
    next();
  };
}
export async function createAuthRouter(
  db: PrismaClient,
  config: AuthEnv,
  rateLimit: RequestHandler,
): Promise<Router> {
  const router = Router();
  const tokens = createTokens(config);
  // Equal bcrypt work for unknown accounts; generated once per process, never persisted.
  const dummyHash = await bcrypt.hash(randomBytes(32).toString('hex'), config.PASSWORD_HASH_COST);
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  router.post(AUTH_PATHS.signup, rateLimit, async (req, res) => {
    const parsed = signupRequestSchema.safeParse(req.body);
    if (!parsed.success)
      throw new HttpError(
        400,
        'INVALID_REQUEST',
        'Provide a valid name, email and password; extra fields are not allowed',
      );
    const { password, ...data } = parsed.data;
    const passwordHash = await bcrypt.hash(password, config.PASSWORD_HASH_COST);
    try {
      const user = await db.user.create({ data: { ...data, passwordHash, role: 'fan' } });
      res.status(201).json({ token: await tokens.issue(user.id), user: publicUser(user) });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new HttpError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
      throw error;
    }
  });
  router.post(AUTH_PATHS.login, rateLimit, async (req, res) => {
    const parsed = loginRequestSchema.safeParse(req.body);
    if (!parsed.success)
      throw new HttpError(400, 'INVALID_REQUEST', 'Provide a valid email and password');
    const user = await db.user.findUnique({ where: { email: parsed.data.email } });
    const valid = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? dummyHash);
    if (!user || !valid)
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    res.json({ token: await tokens.issue(user.id), user: publicUser(user) });
  });
  router.get(AUTH_PATHS.me, authenticate(db, tokens), (req, res) => res.json(req.auth));
  return router;
}

export async function provisionAdmin(db: PrismaClient, input: unknown, cost: number) {
  const parsed = signupRequestSchema.safeParse(input);
  if (!parsed.success) throw new Error('Invalid admin provisioning inputs');
  const existing = await db.user.findUnique({ where: { email: parsed.data.email } });
  if (existing) {
    if (existing.role !== 'admin')
      throw new Error('Existing fan account cannot be promoted by provisioning');
    return 'unchanged' as const;
  }
  const { password, ...data } = parsed.data;
  try {
    await db.user.create({
      data: { ...data, role: 'admin', passwordHash: await bcrypt.hash(password, cost) },
    });
    return 'created' as const;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const current = await db.user.findUnique({ where: { email: data.email } });
      if (current?.role === 'admin') return 'unchanged' as const;
      throw new Error('Existing fan account cannot be promoted by provisioning', { cause: error });
    }
    throw error;
  }
}
