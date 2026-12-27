import { describe, expect, it } from 'vitest';
import { parseApiEnv, parseWorkerEnv } from '../../packages/config/src/index.js';
import { publicEnvSchema, publicSchema } from '../../apps/web/src/lib/env.js';

describe('environment configuration', () => {
  it('starts the foundation without credentials or AI keys', () => {
    expect(parseApiEnv({})).toEqual({
      NODE_ENV: 'development',
      API_PORT: 4000,
      API_REQUEST_TIMEOUT_MS: 30000,
      API_HEADERS_TIMEOUT_MS: 10000,
      API_SHUTDOWN_TIMEOUT_MS: 10000,
      WEB_ORIGIN: 'http://localhost:3000',
    });
    expect(parseWorkerEnv({})).toEqual({ NODE_ENV: 'development' });
  });
  it('rejects a development origin in production', () => {
    for (const WEB_ORIGIN of [undefined, 'http://example.com'])
      expect(() => parseApiEnv({ NODE_ENV: 'production', WEB_ORIGIN })).toThrow('WEB_ORIGIN');
  });
  it('rejects a header deadline beyond the request deadline', () => {
    expect(() => parseApiEnv({ API_REQUEST_TIMEOUT_MS: '5000' })).toThrow('API_HEADERS_TIMEOUT_MS');
  });
  it.each(['0', '65536', '4.5', 'nope', ''])('rejects invalid port %j', (API_PORT) => {
    expect(() => parseApiEnv({ API_PORT })).toThrow('API_PORT');
  });
  it.each(['*', 'https://example.com/path', 'ftp://example.com', 'http://localhost:3000/'])(
    'rejects invalid origin %j',
    (WEB_ORIGIN) => {
      expect(() => parseApiEnv({ WEB_ORIGIN })).toThrow('WEB_ORIGIN');
    },
  );
  it('accepts explicit production configuration and strips unrelated secrets', () => {
    expect(
      parseApiEnv({
        NODE_ENV: 'production',
        API_PORT: '8080',
        WEB_ORIGIN: 'https://krikpulse.example',
        GEMINI_API_KEY: 'secret-marker',
      }),
    ).toEqual({
      API_REQUEST_TIMEOUT_MS: 30000,
      API_HEADERS_TIMEOUT_MS: 10000,
      API_SHUTDOWN_TIMEOUT_MS: 10000,
      NODE_ENV: 'production',
      API_PORT: 8080,
      WEB_ORIGIN: 'https://krikpulse.example',
    });
  });
  it('rejects invalid environments without echoing supplied values', () => {
    expect(() => parseWorkerEnv({ NODE_ENV: 'secret-marker' })).toThrow(
      'Invalid worker environment: NODE_ENV',
    );
    expect(() => parseApiEnv({ API_PORT: 'secret-marker' })).toThrow(
      'Invalid API environment: API_PORT',
    );
  });
  it('keeps development URLs and embedded credentials out of production', () => {
    const schema = publicSchema(true);
    expect(schema.parse({})).toEqual({
      NEXT_PUBLIC_AUTH_TIMEOUT_MS: 15000,
      NEXT_PUBLIC_LIVE_TIMEOUT_MS: 15000,
      NEXT_PUBLIC_RECONNECT_BASE_MS: 500,
      NEXT_PUBLIC_RECONNECT_MAX_MS: 15000,
      NEXT_PUBLIC_HISTORY_LIMIT: 100,
    });
    for (const url of [
      'http://localhost:4000',
      'https://user:fixture@example.com',
      'https://example.com?token=fixture',
    ])
      expect(schema.safeParse({ NEXT_PUBLIC_API_URL: url }).success).toBe(false);
    expect(schema.safeParse({ NEXT_PUBLIC_WS_URL: 'ws://example.com/ws' }).success).toBe(false);
  });
  it('validates public URL protocols separately and drops secrets', () => {
    expect(publicEnvSchema.safeParse({ NEXT_PUBLIC_API_URL: 'javascript:alert(1)' }).success).toBe(
      false,
    );
    expect(publicEnvSchema.safeParse({ NEXT_PUBLIC_WS_URL: 'https://example.com' }).success).toBe(
      false,
    );
    expect(publicEnvSchema.parse({ JWT_SECRET: 'secret-marker' })).not.toHaveProperty('JWT_SECRET');
  });
});
