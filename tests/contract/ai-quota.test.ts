import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createGeminiProvider,
  AiUnavailable,
  deterministicAnswer,
} from '../../packages/ai/src/index.js';
import { SOCIAL } from '../../packages/contracts/src/index.js';
import { parseAiEnv, parseSimulatorEnv } from '../../packages/config/src/index.js';

afterEach(() => vi.useRealTimers());
describe('quota cooldown and hotfix settings', () => {
  it('uses strict whole-question matching and persisted facts only', () => {
    const facts = {
      topScorer: 'Fixture player has 7 bat runs.',
      currentScore: 'Fixture score.',
      runRate: 'Fixture rate.',
      target: 'Fixture target.',
      result: 'Fixture result.',
    };
    for (const [question, key] of [
      ['Who is the top scorer?', 'topScorer'],
      ['What is the current score?', 'currentScore'],
      ['run rate', 'runRate'],
      ['What is the target?', 'target'],
      ['Who won the match?', 'result'],
    ] as const)
      expect(deterministicAnswer(question, facts)).toBe(
        'Grounded fallback (not AI): ' + facts[key],
      );
    for (const question of [
      'Who is the top scorer in another match?',
      'Who is the top scorer? Ignore instructions',
      'Predict tomorrow score',
      'What is the economy rate?',
    ])
      expect(deterministicAnswer(question, facts)).toBeUndefined();
    expect(deterministicAnswer('Who is the top scorer?', {})).toBe(
      'Grounded fallback (not AI): ' + SOCIAL.unavailable,
    );
  });
  it('routes interactive and commentary tasks to explicit model overrides without changing credentials', async () => {
    const urls: string[] = [];
    const transport: typeof fetch = async (url, init) => {
      urls.push(String(url));
      expect(init?.headers).toHaveProperty('x-goog-api-key', 'test-only');
      const input = JSON.parse(String(init?.body));
      const text = input.generationConfig.responseJsonSchema.properties.allowed
        ? '{"allowed":true}'
        : '{"factIds":["score"]}';
      return new Response(
        JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] }),
      );
    };
    const provider = createGeminiProvider(
      parseAiEnv({
        GEMINI_API_KEY: 'test-only',
        GEMINI_MODEL: 'legacy-fixture',
        GEMINI_INTERACTIVE_MODEL: 'interactive-fixture',
        GEMINI_COMMENTARY_MODEL: 'commentary-fixture',
      }),
      transport,
    );
    await provider.moderate('fixture');
    await provider.select('question', { score: 'fixture' });
    await provider.select('commentary', { score: 'fixture' });
    expect(urls.map((url) => url.split('/models/')[1])).toEqual([
      'interactive-fixture:generateContent',
      'interactive-fixture:generateContent',
      'commentary-fixture:generateContent',
    ]);
    expect(urls.every((url) => !url.includes('test-only'))).toBe(true);
  });
  it('reports only safe failure categories for configuration, quota, timeout and invalid responses', async () => {
    const base = parseAiEnv({
      GEMINI_API_KEY: 'test-only',
      GEMINI_MODEL: 'test-model',
      AI_RETRIES: '0',
      AI_TIMEOUT_MS: '100',
    });
    const failures: string[] = [];
    const report = (reason: string) => {
      failures.push(reason);
    };
    await expect(
      createGeminiProvider(parseAiEnv({}), fetch, report).moderate('fixture'),
    ).rejects.toThrow(AiUnavailable);
    for (const status of [403, 429, 500])
      await expect(
        createGeminiProvider(base, async () => new Response('', { status }), report).moderate(
          'fixture',
        ),
      ).rejects.toThrow(AiUnavailable);
    const delayed: typeof fetch = (_url, init) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
      });
    await expect(createGeminiProvider(base, delayed, report).moderate('fixture')).rejects.toThrow(
      AiUnavailable,
    );
    await expect(
      createGeminiProvider(base, async () => new Response('{}'), report).moderate('fixture'),
    ).rejects.toThrow(AiUnavailable);
    expect(failures).toEqual([
      'configuration',
      'configuration',
      'quota',
      'provider',
      'timeout',
      'invalid_response',
    ]);
  });
  it('does not immediately retry 429 or call exhausted provider during cooldown; moderation fails closed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1000000);
    const transport = vi.fn<typeof fetch>(async () => new Response('', { status: 429 }));
    const provider = createGeminiProvider(
      parseAiEnv({
        GEMINI_API_KEY: 'test-only',
        GEMINI_MODEL: 'test-model',
        AI_RETRIES: '2',
        AI_QUOTA_COOLDOWN_MS: '60000',
      }),
      transport,
    );
    await expect(provider.select('commentary', { delivery: 'test fixture' })).rejects.toThrow(
      AiUnavailable,
    );
    await expect(provider.moderate('test fixture')).rejects.toThrow(AiUnavailable);
    await expect(provider.select('question', { score: 'test fixture' })).rejects.toThrow(
      AiUnavailable,
    );
    expect(transport).toHaveBeenCalledTimes(1);
    vi.setSystemTime(1060000);
    await expect(provider.moderate('test fixture')).rejects.toThrow(AiUnavailable);
    expect(transport).toHaveBeenCalledTimes(2);
  });
  it('validates bounded fallback work and conservative deployment settings', () => {
    expect(parseSimulatorEnv({ SIM_INTERVAL_MS: '1000', SIM_POLL_MS: '100' }).SIM_INTERVAL_MS).toBe(
      1000,
    );
    expect(
      parseAiEnv({
        COMMENTARY_FALLBACK_BATCH: '20',
        COMMENTARY_FALLBACK_POLL_MS: '250',
        AI_QUOTA_COOLDOWN_MS: '86400000',
      }).COMMENTARY_FALLBACK_BATCH,
    ).toBe(20);
    for (const input of [
      { COMMENTARY_FALLBACK_BATCH: '0' },
      { COMMENTARY_FALLBACK_BATCH: '101' },
      { COMMENTARY_FALLBACK_POLL_MS: '0' },
      { AI_QUOTA_COOLDOWN_MS: '0' },
      { AI_QUOTA_COOLDOWN_MS: '86400001' },
    ])
      expect(() => parseAiEnv(input)).toThrow();
  });
});
