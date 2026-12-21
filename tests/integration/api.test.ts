import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../apps/api/src/app.js';
import { createLogger } from '../../packages/logger/src/index.js';
import { parseApiEnv } from '../../packages/config/src/index.js';

function fixture() {
  const lines: string[] = [];
  return {
    app: createApp(
      parseApiEnv({ NODE_ENV: 'test' }),
      createLogger('test', (line) => lines.push(line)),
    ),
    lines,
  };
}
describe('API foundation', () => {
  it('returns the exact health response and security headers', async () => {
    const { app } = fixture();
    const response = await request(app).get('/api/health').expect(200);
    expect(response.body).toEqual({ status: 'ok' });
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['x-request-id']).toMatch(/^[a-f0-9-]{36}$/);
  });
  it('returns a consistent 404 including its request ID', async () => {
    const { app } = fixture();
    const response = await request(app).get('/api/matches').expect(404);
    expect(response.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
        requestId: response.headers['x-request-id'],
      },
    });
  });
  it('rejects malformed JSON without exposing parser details', async () => {
    const { app, lines } = fixture();
    const response = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"password":"secret-marker",')
      .expect(400);
    expect(response.body.error.code).toBe('INVALID_JSON');
    expect(JSON.stringify(response.body)).not.toContain('secret-marker');
    expect(lines.join()).not.toContain('secret-marker');
  });
  it('bounds JSON payloads', async () => {
    const { app } = fixture();
    const response = await request(app)
      .post('/api/matches/demo/chat')
      .send({ text: 'x'.repeat(17 * 1024) })
      .expect(413);
    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
  it('uses the configured CORS origin and supports preflight', async () => {
    const { app } = fixture();
    const allowed = await request(app)
      .options('/api/health')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'GET')
      .expect(204);
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    const other = await request(app)
      .get('/api/health')
      .set('Origin', 'https://untrusted.example')
      .expect(200);
    expect(other.headers['access-control-allow-origin']).not.toBe('https://untrusted.example');
  });
  it('generates unique IDs instead of trusting incoming values and logs safe metadata', async () => {
    const { app, lines } = fixture();
    const first = await request(app)
      .get('/api/health?token=secret-marker')
      .set('X-Request-Id', 'untrusted')
      .expect(200);
    const second = await request(app).get('/api/health').expect(200);
    expect(first.headers['x-request-id']).not.toBe('untrusted');
    expect(first.headers['x-request-id']).not.toBe(second.headers['x-request-id']);
    expect(lines.join()).not.toContain('secret-marker');
    expect(JSON.parse(lines[0]!)).toMatchObject({
      event: 'request.completed',
      status: 200,
      requestId: first.headers['x-request-id'],
    });
  });
});
