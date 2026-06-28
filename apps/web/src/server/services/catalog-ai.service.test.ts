import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as aiClient from '../ai/client';
import * as langfuse from '../ai/langfuse';

vi.mock('../ai/client', () => ({ llm: vi.fn() }));
vi.mock('../ai/langfuse', () => ({ getLangfuse: vi.fn(() => null) }));

import {
  catalogTranslateField,
  catalogSuggestText,
  catalogSuggestItems,
  catalogSortItems,
} from './catalog-ai.service';
import type { RequestContext } from '../http/context';

const completeMock = vi.fn();

const ctx = {
  requestId: 'r1',
  prisma: { ai_prompt_log: { create: vi.fn().mockReturnValue(Promise.resolve()) } } as never,
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
} as unknown as RequestContext;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(aiClient.llm).mockReturnValue({ complete: completeMock, stream: vi.fn() } as never);
  vi.mocked(langfuse.getLangfuse).mockReturnValue(null as never);
  completeMock.mockReset();
});

// ─── catalogTranslateField ────────────────────────────────────────────────────

describe('catalogTranslateField', () => {
  it('returns only requested-locale string values', async () => {
    completeMock.mockResolvedValue({
      text: '{"es":"Hola","fr":"Bonjour","de":123}',
      model: 'm', usage: { inputTokens: 1, outputTokens: 2 },
    });
    const res = await catalogTranslateField(ctx, {
      text: 'Hello', sourceLang: 'en', targetLocales: ['es', 'fr', 'de'], field: 'name',
    });
    // de dropped (non-string); en not requested
    expect(res).toEqual({ es: 'Hola', fr: 'Bonjour' });
    expect(ctx.prisma.ai_prompt_log.create).toHaveBeenCalled();
  });

  it('extracts JSON embedded in prose', async () => {
    completeMock.mockResolvedValue({ text: 'Sure: {"es":"Hola"} done', model: 'm', usage: undefined });
    const res = await catalogTranslateField(ctx, {
      text: 'Hello', sourceLang: 'en', targetLocales: ['es'], field: 'label',
    });
    expect(res).toEqual({ es: 'Hola' });
  });

  it('returns {} on a non-JSON response and warns', async () => {
    completeMock.mockResolvedValue({ text: 'totally not json', model: 'm', usage: undefined });
    const res = await catalogTranslateField(ctx, {
      text: 'Hello', sourceLang: 'en', targetLocales: ['es'], field: 'description',
    });
    expect(res).toEqual({});
    expect(ctx.logger.warn).toHaveBeenCalled();
  });
});

// ─── catalogSuggestText ───────────────────────────────────────────────────────

describe('catalogSuggestText', () => {
  it('returns up to `count` string suggestions', async () => {
    completeMock.mockResolvedValue({ text: '["a","b","c","d"]', model: 'm', usage: undefined });
    const res = await catalogSuggestText(ctx, { field: 'name', lang: 'en', count: 3 });
    expect(res).toEqual(['a', 'b', 'c']);
  });

  it('filters out non-string entries', async () => {
    completeMock.mockResolvedValue({ text: '["a",2,null,"b"]', model: 'm', usage: undefined });
    const res = await catalogSuggestText(ctx, { field: 'label', lang: 'es', count: 5 });
    expect(res).toEqual(['a', 'b']);
  });

  it('returns [] when the response is not an array', async () => {
    completeMock.mockResolvedValue({ text: '{"not":"array"}', model: 'm', usage: undefined });
    const res = await catalogSuggestText(ctx, { field: 'name', lang: 'en', count: 3 });
    expect(res).toEqual([]);
    expect(ctx.logger.warn).toHaveBeenCalled();
  });
});

// ─── catalogSuggestItems ──────────────────────────────────────────────────────

describe('catalogSuggestItems', () => {
  const base = { catalogName: 'Statuses', existingCodes: [], targetLocales: ['en', 'es'], count: 5 };

  it('normalizes codes to kebab-case and keeps only string labels', async () => {
    // tryExtractJson prefers a {…} slice; with >1 object that slice is invalid
    // JSON so it falls through to the [...] array branch (the realistic path).
    completeMock.mockResolvedValue({
      text: '[{"code":"Foo Bar!","labels":{"en":"Foo Bar","es":"Foo","de":5}},{"code":"x","labels":{}}]',
      model: 'm', usage: undefined,
    });
    const res = await catalogSuggestItems(ctx, base);
    expect(res).toEqual([
      { code: 'foo-bar-', labels: { en: 'Foo Bar', es: 'Foo' } },
      { code: 'x', labels: {} },
    ]);
  });

  it('drops entries with an empty code and respects `count`', async () => {
    completeMock.mockResolvedValue({
      text: '[{"code":"a","labels":{}},{"code":"","labels":{}},{"code":"b","labels":{}}]',
      model: 'm', usage: undefined,
    });
    const res = await catalogSuggestItems(ctx, { ...base, count: 1 });
    expect(res).toEqual([{ code: 'a', labels: {} }]);
  });

  it('returns [] for a non-array response', async () => {
    completeMock.mockResolvedValue({ text: 'nope', model: 'm', usage: undefined });
    expect(await catalogSuggestItems(ctx, base)).toEqual([]);
  });
});

// ─── catalogSortItems ─────────────────────────────────────────────────────────

describe('catalogSortItems', () => {
  const items = [
    { id: 'a', code: 'a', label: 'A' },
    { id: 'b', code: 'b', label: 'B' },
    { id: 'c', code: 'c', label: 'C' },
  ];

  it('short-circuits on an empty item list (no LLM call)', async () => {
    const res = await catalogSortItems(ctx, { catalogName: 'X', items: [] });
    expect(res).toEqual([]);
    expect(completeMock).not.toHaveBeenCalled();
  });

  it('reorders by the returned ids, appending omitted ids in input order', async () => {
    completeMock.mockResolvedValue({ text: '["c","a"]', model: 'm', usage: undefined });
    const res = await catalogSortItems(ctx, { catalogName: 'X', items });
    expect(res).toEqual(['c', 'a', 'b']);
  });

  it('ignores unknown/duplicate ids from the model', async () => {
    completeMock.mockResolvedValue({ text: '["b","b","zzz","a","c"]', model: 'm', usage: undefined });
    const res = await catalogSortItems(ctx, { catalogName: 'X', items });
    expect(res).toEqual(['b', 'a', 'c']);
  });

  it('falls back to input order on a non-array response', async () => {
    completeMock.mockResolvedValue({ text: '{}', model: 'm', usage: undefined });
    const res = await catalogSortItems(ctx, { catalogName: 'X', items });
    expect(res).toEqual(['a', 'b', 'c']);
  });
});
