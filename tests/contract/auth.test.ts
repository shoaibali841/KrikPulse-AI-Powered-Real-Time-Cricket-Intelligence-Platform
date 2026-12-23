import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  signupRequestSchema,
  loginRequestSchema,
  publicUserSchema,
} from '../../packages/contracts/src/index.js';
import {
  parseAuthEnv,
  parseDatabaseEnv,
  parseTestDatabaseEnv,
} from '../../packages/config/src/index.js';

const input = { name: 'Fan', email: ' FAN@EXAMPLE.COM ', password: 'long test password' };
describe('authentication contracts and configuration', () => {
  it('normalizes email and name without altering passwords', () => {
    expect(signupRequestSchema.parse({ ...input, name: ' Fan ' })).toEqual({
      ...input,
      name: 'Fan',
      email: 'fan@example.com',
    });
  });
  it.each([
    { email: 'bad' },
    { name: ' ' },
    { name: 'x'.repeat(101) },
    { password: 'short' },
    { password: 'é'.repeat(37) },
    { role: 'admin' },
  ])('rejects invalid signup %j', (change) => {
    expect(signupRequestSchema.safeParse({ ...input, ...change }).success).toBe(false);
  });
  it('rejects extra login fields and unsafe public user fields', () => {
    expect(loginRequestSchema.safeParse(input).success).toBe(false);
    expect(
      publicUserSchema.safeParse({ id: 'bad', ...input, role: 'fan', passwordHash: 'hidden' })
        .success,
    ).toBe(false);
  });
  it('requires a signing secret without echoing it', () => {
    expect(() =>
      parseAuthEnv({ REDIS_URL: 'redis://localhost', JWT_SECRET: 'secret-marker' }),
    ).toThrow('JWT_SECRET');
    expect(() =>
      parseAuthEnv({ REDIS_URL: 'redis://localhost', JWT_SECRET: 'secret-marker' }),
    ).not.toThrow('secret-marker');
  });
  it('rejects insecure production infrastructure and hashing costs', () => {
    expect(() =>
      parseDatabaseEnv({ NODE_ENV: 'production', DATABASE_URL: 'postgresql://localhost/live' }),
    ).toThrow('DATABASE_URL');
    expect(() =>
      parseAuthEnv({
        NODE_ENV: 'production',
        REDIS_URL: 'redis://localhost',
        JWT_SECRET: randomBytes(32).toString('hex'),
      }),
    ).toThrow('REDIS_URL');
    expect(() => parseAuthEnv({ PASSWORD_HASH_COST: '4' })).toThrow('PASSWORD_HASH_COST');
  });
  it.each([
    'postgresql://localhost/krikpulse',
    'postgresql://localhost/production',
    'postgresql://localhost/krikpulse_test_auth?schema=public',
  ])('refuses unsafe integration target %s', (TEST_DATABASE_URL) => {
    expect(() => parseTestDatabaseEnv({ NODE_ENV: 'test', TEST_DATABASE_URL })).toThrow();
  });
  it('requires test mode and a distinct database', () => {
    const url = 'postgresql://localhost/krikpulse_test_auth';
    expect(() =>
      parseTestDatabaseEnv({ NODE_ENV: 'production', TEST_DATABASE_URL: url }),
    ).toThrow();
    expect(() =>
      parseTestDatabaseEnv({ NODE_ENV: 'test', TEST_DATABASE_URL: url, DATABASE_URL: url }),
    ).toThrow();
    expect(parseTestDatabaseEnv({ NODE_ENV: 'test', TEST_DATABASE_URL: url }).DATABASE_URL).toBe(
      url,
    );
  });
});
