import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ai/env caches the parsed result lazily on first access. Each test resets the
// module registry and rebuilds process.env so the Proxy re-parses fresh.
const AI_KEYS = [
  'AI_MODEL', 'AI_KEY', 'AI_BASE_URL', 'AI_EMBEDDING_MODEL', 'AI_VISION_MODEL',
  'AI_VISION_KEY', 'AI_VISION_BASE_URL', 'AI_EMBEDDING_KEY', 'AI_EMBEDDING_BASE_URL',
  'AI_EMBEDDING_DIMS', 'AI_TIMEOUT_MS', 'AI_MAX_OUTPUT_TOKENS',
  'OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OPENAI_MODEL', 'OPENAI_EMBEDDING_MODEL',
  'ANTHROPIC_API_KEY', 'ANTHROPIC_MODEL',
] as const;

let saved: Record<string, string | undefined>;

beforeEach(() => {
  saved = {};
  for (const k of AI_KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  vi.resetModules();
});

afterEach(() => {
  for (const k of AI_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

async function load() {
  return import('./env');
}

describe('aiEnv defaults', () => {
  it('falls back to gpt-4o-mini + text-embedding-3-small when nothing is set', async () => {
    const { aiEnv, hasAiKey } = await load();
    expect(aiEnv.AI_MODEL).toBe('gpt-4o-mini');
    expect(aiEnv.AI_EMBEDDING_MODEL).toBe('text-embedding-3-small');
    expect(aiEnv.AI_KEY).toBeUndefined();
    expect(hasAiKey()).toBe(false);
    expect(aiEnv.AI_EMBEDDING_DIMS).toBe(1536);
    expect(aiEnv.AI_MAX_OUTPUT_TOKENS).toBe(2000);
  });
});

describe('AI_* canonical precedence', () => {
  it('prefers AI_* over legacy OPENAI_*/ANTHROPIC_*', async () => {
    process.env.AI_MODEL = 'gpt-5-nano';
    process.env.AI_KEY = 'sk-ai';
    process.env.OPENAI_MODEL = 'old';
    process.env.OPENAI_API_KEY = 'sk-old';
    const { aiEnv, hasAiKey } = await load();
    expect(aiEnv.AI_MODEL).toBe('gpt-5-nano');
    expect(aiEnv.AI_KEY).toBe('sk-ai');
    expect(hasAiKey()).toBe(true);
  });

  it('falls back to legacy vars when AI_* are absent', async () => {
    process.env.OPENAI_MODEL = 'legacy-model';
    process.env.ANTHROPIC_API_KEY = 'sk-anthropic';
    const { aiEnv } = await load();
    expect(aiEnv.AI_MODEL).toBe('legacy-model');
    expect(aiEnv.AI_KEY).toBe('sk-anthropic');
  });
});

describe('base URL normalization', () => {
  it('strips a chat/completions endpoint suffix and trailing slashes', async () => {
    process.env.AI_BASE_URL = 'https://api.x.com/v1/chat/completions/';
    const { aiEnv } = await load();
    expect(aiEnv.AI_BASE_URL).toBe('https://api.x.com/v1');
  });

  it('strips a responses suffix', async () => {
    process.env.AI_BASE_URL = 'https://api.x.com/v1/responses';
    const { aiEnv } = await load();
    expect(aiEnv.AI_BASE_URL).toBe('https://api.x.com/v1');
  });
});

describe('vision + embedding fallbacks', () => {
  it('vision config falls back to the unified text config', async () => {
    process.env.AI_MODEL = 'm';
    process.env.AI_KEY = 'k';
    process.env.AI_BASE_URL = 'https://b/v1';
    const { aiEnv } = await load();
    expect(aiEnv.AI_VISION_MODEL).toBe('m');
    expect(aiEnv.AI_VISION_KEY).toBe('k');
    expect(aiEnv.AI_VISION_BASE_URL).toBe('https://b/v1');
    expect(aiEnv.AI_EMBEDDING_KEY).toBe('k');
  });

  it('vision overrides win when set', async () => {
    process.env.AI_MODEL = 'm';
    process.env.AI_VISION_MODEL = 'vision-m';
    const { aiEnv } = await load();
    expect(aiEnv.AI_VISION_MODEL).toBe('vision-m');
  });
});
