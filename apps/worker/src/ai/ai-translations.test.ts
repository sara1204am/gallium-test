// ai-translations: getModel/getAppContext read env+prisma; callAi gates on the
// AI key then delegates to complete(); extractJson is a resilient JSON parser.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { complete, hasAiKey, findUnique } = vi.hoisted(() => ({
  complete: vi.fn(),
  hasAiKey: vi.fn(),
  findUnique: vi.fn(),
}));
vi.mock('./llm', () => ({ complete }));
vi.mock('./openai-client', () => ({ hasAiKey }));
vi.mock('../prisma', () => ({ prisma: { translation_module_settings: { findUnique } } }));
vi.mock('../env', () => ({ env: { AI_MODEL: 'gpt-test' } }));

import { getModel, getAppContext, callAi, extractJson } from './ai-translations';

beforeEach(() => {
  complete.mockReset();
  hasAiKey.mockReset();
  findUnique.mockReset();
});

describe('getModel', () => {
  it('returns the env AI_MODEL', () => {
    expect(getModel()).toBe('gpt-test');
  });
});

describe('getAppContext', () => {
  it('returns the stored appContext', async () => {
    findUnique.mockResolvedValue({ appContext: 'NGO platform' });
    expect(await getAppContext()).toBe('NGO platform');
    expect(findUnique).toHaveBeenCalledWith({ where: { id: 'singleton' } });
  });

  it('returns an empty string when no settings row exists', async () => {
    findUnique.mockResolvedValue(null);
    expect(await getAppContext()).toBe('');
  });
});

describe('callAi', () => {
  it('throws ai_not_configured when no key is set', async () => {
    hasAiKey.mockReturnValue(false);
    await expect(callAi({ system: 'S', user: 'U' })).rejects.toThrow('ai_not_configured');
    expect(complete).not.toHaveBeenCalled();
  });

  it('delegates to complete() and parses JSON from the response', async () => {
    hasAiKey.mockReturnValue(true);
    complete.mockResolvedValue('{"a":1}');
    const res = await callAi<{ a: number }>({ system: 'S', user: 'U', maxTokens: 200 });
    expect(complete).toHaveBeenCalledWith({ system: 'S', user: 'U', maxTokens: 200 });
    expect(res).toEqual({ text: '{"a":1}', json: { a: 1 }, model: 'gpt-test' });
  });

  it('defaults maxTokens to 1024 and returns json:null on unparseable text', async () => {
    hasAiKey.mockReturnValue(true);
    complete.mockResolvedValue('not json at all');
    const res = await callAi({ system: 'S', user: 'U' });
    expect(complete).toHaveBeenCalledWith({ system: 'S', user: 'U', maxTokens: 1024 });
    expect(res.json).toBeNull();
  });
});

describe('extractJson', () => {
  it('parses raw JSON', () => {
    expect(extractJson('{"x":1}')).toEqual({ x: 1 });
  });

  it('parses JSON inside a fenced code block', () => {
    expect(extractJson('Here:\n```json\n{"y":2}\n```\nthanks')).toEqual({ y: 2 });
  });

  it('extracts an object embedded in prose', () => {
    expect(extractJson('blah {"z":3} blah')).toEqual({ z: 3 });
  });

  it('extracts a JSON array embedded in prose', () => {
    expect(extractJson('result: [1,2,3] done')).toEqual([1, 2, 3]);
  });

  it('returns null when nothing parses', () => {
    expect(extractJson('no json here')).toBeNull();
  });
});
