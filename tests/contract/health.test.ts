import { describe, expect, it } from 'vitest';
import { healthResponseSchema } from '../../packages/contracts/src/index.js';

describe('health contract', () => {
  it('accepts the exact documented response', () => {
    expect(healthResponseSchema.parse({ status: 'ok' })).toEqual({ status: 'ok' });
  });
  it.each([{}, { status: 'down' }, { status: 'ok', secret: 'unexpected' }])(
    'rejects invalid response %j',
    (body) => {
      expect(healthResponseSchema.safeParse(body).success).toBe(false);
    },
  );
});
