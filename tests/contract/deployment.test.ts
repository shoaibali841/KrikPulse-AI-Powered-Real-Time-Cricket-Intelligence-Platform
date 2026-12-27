import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  parseAuthEnv,
  parseApiEnv,
  parseDatabaseEnv,
  parseAiEnv,
  parseSimulatorEnv,
  parseRealtimeEnv,
} from '../../packages/config/src/index.js';
import { createApp } from '../../apps/api/src/app.js';
import { createLogger } from '../../packages/logger/src/index.js';

const production = { NODE_ENV: 'production', JWT_SECRET: randomBytes(32).toString('hex') };
const privateUrl = 'redis://default:test-only-password@redis.railway.internal:6379';
describe('production deployment boundaries', () => {
  it('rejects plaintext Redis by default, including private hosts', () => {
    for (const REDIS_URL of [privateUrl, 'redis://default:test-only-password@public.example:6379'])
      expect(() => parseAuthEnv({ ...production, REDIS_URL })).toThrow('REDIS_URL');
  });
  it('accepts only explicitly enabled authenticated private Redis', () => {
    expect(
      parseAuthEnv({ ...production, REDIS_URL: privateUrl, REDIS_ALLOW_RAILWAY_PRIVATE: 'true' })
        .REDIS_URL,
    ).toBe(privateUrl);
    expect(() =>
      parseAuthEnv({ ...production, REDIS_URL: privateUrl, REDIS_ALLOW_RAILWAY_PRIVATE: 'false' }),
    ).toThrow('REDIS_URL');
    expect(() =>
      parseAuthEnv({ ...production, REDIS_URL: privateUrl, REDIS_ALLOW_RAILWAY_PRIVATE: '1' }),
    ).toThrow('REDIS_ALLOW_RAILWAY_PRIVATE');
  });
  it.each([
    'redis.railway.internal.evil.example',
    'evilrailway.internal',
    'railway.internal',
    'other.redis.railway.internal',
    'redis.railway.internal.',
    'localhost',
    '127.0.0.1',
    '[::1]',
    'public.example',
    '-redis.railway.internal',
    'redis-.railway.internal',
  ])('rejects untrusted private exception hostname %s', (host) => {
    expect(() =>
      parseAuthEnv({
        ...production,
        REDIS_ALLOW_RAILWAY_PRIVATE: 'true',
        REDIS_URL: `redis://default:test-only-password@${host}:6379`,
      }),
    ).toThrow('REDIS_URL');
  });
  it.each([
    'redis://redis.railway.internal:6379',
    'redis://default@redis.railway.internal:6379',
    'redis://:test-only-password@redis.railway.internal:6379',
    'redis://default:%20@redis.railway.internal:6379',
    'redis://default:%ZZ@redis.railway.internal:6379',
    privateUrl + '?host=public.example',
    privateUrl + '#public',
    privateUrl + '/not-a-db',
  ])('rejects missing/malformed credentials or URL modifiers: %s', (REDIS_URL) => {
    expect(() =>
      parseAuthEnv({ ...production, REDIS_URL, REDIS_ALLOW_RAILWAY_PRIVATE: 'true' }),
    ).toThrow('REDIS_URL');
  });
  it('preserves Redis TLS and local development behavior', () => {
    expect(
      parseAuthEnv({
        ...production,
        REDIS_URL: 'rediss://default:test-only-password@redis.example:6380',
      }).REDIS_ALLOW_RAILWAY_PRIVATE,
    ).toBe(false);
    expect(
      parseAuthEnv({ JWT_SECRET: production.JWT_SECRET, REDIS_URL: 'redis://localhost:6380' })
        .REDIS_URL,
    ).toBe('redis://localhost:6380');
  });
  it.each([
    '',
    '?sslmode=disable',
    '?sslmode=require',
    '?sslmode=verify-ca',
    '?sslmode=verify-full&sslmode=disable',
    '?sslmode=disable&sslmode=verify-full',
  ])('requires one unambiguous PostgreSQL verify-full setting: %s', (query) => {
    expect(() =>
      parseDatabaseEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://fixture.example/db' + query,
      }),
    ).toThrow('DATABASE_URL');
  });
  it('accepts a portable CA path without accessing any database or certificate', () => {
    const DATABASE_URL =
      'postgresql://fixture.example:5432/db?sslmode=verify-full&sslrootcert=/tmp/krikpulse-ca.crt';
    expect(parseDatabaseEnv({ NODE_ENV: 'production', DATABASE_URL }).DATABASE_URL).toBe(
      DATABASE_URL,
    );
    expect(parseDatabaseEnv({ DATABASE_URL: 'postgresql://localhost/dev' }).NODE_ENV).toBe(
      'development',
    );
  });
  it('uses PORT when API_PORT is absent and preserves explicit API_PORT precedence', () => {
    const config = {
      NODE_ENV: 'production',
      WEB_ORIGIN: 'https://krikpulse-live-india-ai-open-2026.vercel.app',
    };
    expect(parseApiEnv({ ...config, PORT: '8080' }).API_PORT).toBe(8080);
    expect(parseApiEnv({ ...config, PORT: '8080', API_PORT: '4100' }).API_PORT).toBe(4100);
    expect(parseApiEnv({}).API_PORT).toBe(4000);
    for (const PORT of ['', '0', '65536', 'not-a-port'])
      expect(() => parseApiEnv({ ...config, PORT })).toThrow('API_PORT');
  });
  it('does not trust forged forwarding headers for auth limiter identity', async () => {
    const app = createApp(
      parseApiEnv({}),
      createLogger('deployment-test', () => {}),
    );
    expect(app.get('trust proxy')).toBe(false);
    // Existing app terminates unmatched routes; inspect req.ip before that middleware.
    const router = await import('express');
    const probe = router.Router();
    probe.get('/probe', (req, res) => {
      res.json({ ip: req.ip, ips: req.ips });
    });
    const tested = createApp(
      parseApiEnv({}),
      createLogger('deployment-test', () => {}),
      probe,
    );
    const normal = await request(tested).get('/probe');
    const forged = await request(tested)
      .get('/probe')
      .set('X-Forwarded-For', '203.0.113.10')
      .set('X-Real-IP', '203.0.113.11');
    expect(normal.status).toBe(200);
    expect(forged.body).toEqual(normal.body);
    expect(forged.body.ips).toEqual([]);
  });
  it('validates the documented conservative service settings', () => {
    expect(
      parseDatabaseEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://fixture.example/db?sslmode=verify-full',
        DATABASE_POOL_MAX: '3',
      }).DATABASE_POOL_MAX,
    ).toBe(3);
    expect(
      parseAiEnv({
        AI_CONCURRENCY: '1',
        AI_RETRIES: '0',
        AI_TIMEOUT_MS: '3000',
        COMMENTARY_POLL_MS: '1000',
        COMMENTARY_LEASE_MS: '15000',
        COMMENTARY_RETRY_MAX_MS: '60000',
      }).AI_RETRIES,
    ).toBe(0);
    expect(parseSimulatorEnv({ SIM_INTERVAL_MS: '2000', SIM_POLL_MS: '250' }).SIM_INTERVAL_MS).toBe(
      2000,
    );
    expect(
      parseRealtimeEnv({
        WS_MAX_CONNECTIONS: '100',
        WS_UPGRADES_PER_SECOND: '25',
        PUB_BATCH: '10',
        PUB_POLL_MS: '250',
        WS_RECONCILE_MS: '250',
      }).WS_MAX_CONNECTIONS,
    ).toBe(100);
  });
});
