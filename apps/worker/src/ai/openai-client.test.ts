// openai-client builds OpenAI-compatible clients from the unified AI_* env.
// We mock the openai SDK constructor and a mutable env object.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { OpenAICtor, env } = vi.hoisted(() => ({
  OpenAICtor: vi.fn(),
  env: {} as Record<string, unknown>,
}));
vi.mock('openai', () => ({ default: OpenAICtor }));
vi.mock('../env', () => ({ env }));

import { hasAiKey, buildAiClient, buildAiClientFor } from './openai-client';

beforeEach(() => {
  OpenAICtor.mockReset();
  for (const k of Object.keys(env)) delete env[k];
});

describe('hasAiKey', () => {
  it('reflects whether AI_KEY is set', () => {
    expect(hasAiKey()).toBe(false);
    env.AI_KEY = 'sk-1';
    expect(hasAiKey()).toBe(true);
  });
});

describe('buildAiClient', () => {
  it('throws when AI_KEY is missing', () => {
    expect(() => buildAiClient()).toThrow(/AI key not configured/);
  });

  it('passes apiKey and baseURL when both are set, merging caller opts', () => {
    env.AI_KEY = 'sk-1';
    env.AI_BASE_URL = 'https://api.local/v1';
    buildAiClient({ timeout: 1000 });
    expect(OpenAICtor).toHaveBeenCalledWith({
      apiKey: 'sk-1',
      timeout: 1000,
      baseURL: 'https://api.local/v1',
    });
  });

  it('omits baseURL when AI_BASE_URL is unset', () => {
    env.AI_KEY = 'sk-1';
    buildAiClient();
    expect(OpenAICtor).toHaveBeenCalledWith({ apiKey: 'sk-1' });
  });
});

describe('buildAiClientFor', () => {
  it('uses the explicit key and the explicit baseUrl', () => {
    env.AI_BASE_URL = 'https://shared/v1';
    buildAiClientFor('byo-key', 'https://byo/v1');
    expect(OpenAICtor).toHaveBeenCalledWith({ apiKey: 'byo-key', baseURL: 'https://byo/v1' });
  });

  it('falls back to AI_BASE_URL when no explicit baseUrl is given', () => {
    env.AI_BASE_URL = 'https://shared/v1';
    buildAiClientFor('byo-key');
    expect(OpenAICtor).toHaveBeenCalledWith({ apiKey: 'byo-key', baseURL: 'https://shared/v1' });
  });

  it('omits baseURL entirely when neither is given', () => {
    buildAiClientFor('byo-key');
    expect(OpenAICtor).toHaveBeenCalledWith({ apiKey: 'byo-key' });
  });
});
