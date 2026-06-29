// Coverage gaps for ai-databrowser.service: the surfaces NOT exercised by
// ai-databrowser.service.test.ts (which covers nlFilter/smartColumns/smartSort).
// Here: summarize, suggestPresets, suggestFilters, suggestForEmpty,
// extendFilter, explainRow — success, ACL-denied, and invalid-response paths.
//
// NOTE: only the NON-streaming `complete()` paths are covered. The service has
// no LLM-stream branch of its own (it never calls `.stream()`), so there is
// nothing stream-shaped left uncovered here.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as aclMod from '../auth/acl';

const completeMock = vi.fn();
vi.mock('../ai/client', () => ({ llm: () => ({ complete: completeMock }) }));
vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

import {
  summarize,
  suggestPresets,
  suggestFilters,
  suggestForEmpty,
  extendFilter,
  explainRow,
} from './ai-databrowser.service';

const ctx = {
  prisma: { ai_prompt_log: { create: vi.fn().mockResolvedValue({}) } } as never,
  logger: { warn: vi.fn() } as never,
  user: { id: 'u1', officeIds: ['o1'] },
} as never;

const fields = [{ name: 'first_name', type: 'text' as const }];

function mockLlm(obj: unknown) {
  completeMock.mockReset().mockResolvedValue({
    text: JSON.stringify(obj), model: 'm', usage: { inputTokens: 1, outputTokens: 1 },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(aclMod.enforce).mockReset().mockResolvedValue(true);
});

describe('summarize', () => {
  const input = { intent: 'overview', totalCount: 10, breakdowns: [] };
  it('returns the validated summary', async () => {
    mockLlm({ summary: 'Ten records.' });
    await expect(summarize(ctx, ['admin'], input)).resolves.toEqual({ summary: 'Ten records.' });
  });
  it('rejects when ACL denies', async () => {
    vi.mocked(aclMod.enforce).mockResolvedValueOnce(false);
    await expect(summarize(ctx, ['viewer'], input)).rejects.toThrow(/ai_read_denied/);
  });
  it('rejects invalid output', async () => {
    mockLlm({ nope: true });
    await expect(summarize(ctx, ['admin'], input)).rejects.toThrow(/ai_invalid_response/);
  });
});

describe('suggestPresets', () => {
  it('returns validated presets', async () => {
    mockLlm({ presets: [{ id: 'p', label: 'Active', filterGroups: [{ operator: 'AND', conditions: [{ field: 'first_name', op: 'contains', value: 'a' }] }] }] });
    const out = await suggestPresets(ctx, ['admin'], { allowedFields: fields });
    expect(out.presets).toHaveLength(1);
  });
  it('rejects invalid output', async () => {
    mockLlm({ presets: 'bad' });
    await expect(suggestPresets(ctx, ['admin'], { allowedFields: fields })).rejects.toThrow(/ai_invalid_response/);
  });
});

describe('suggestFilters', () => {
  it('returns validated suggestions', async () => {
    mockLlm({ suggestions: [{ label: 'Recent', confidence: 0.8, filterGroups: [{ operator: 'AND', conditions: [{ field: 'first_name', op: 'contains', value: 'x' }] }] }] });
    const out = await suggestFilters(ctx, ['admin'], { query: 'recent', allowedFields: fields });
    expect(out.suggestions[0]?.label).toBe('Recent');
  });
  it('rejects when ACL denies', async () => {
    vi.mocked(aclMod.enforce).mockResolvedValueOnce(false);
    await expect(suggestFilters(ctx, ['viewer'], { query: 'x', allowedFields: fields })).rejects.toThrow(/ai_read_denied/);
  });
});

describe('suggestForEmpty', () => {
  it('returns validated suggestions for the empty-state surface', async () => {
    mockLlm({ suggestions: [] });
    await expect(suggestForEmpty(ctx, ['admin'], { query: 'x', allowedFields: fields })).resolves.toEqual({ suggestions: [] });
  });
  it('rejects invalid output', async () => {
    mockLlm({});
    await expect(suggestForEmpty(ctx, ['admin'], { query: 'x', allowedFields: fields })).rejects.toThrow(/ai_invalid_response/);
  });
});

describe('extendFilter', () => {
  it('returns validated filter groups', async () => {
    mockLlm({ filterGroups: [] });
    await expect(extendFilter(ctx, ['admin'], { allowedFields: fields, currentGroups: [] })).resolves.toEqual({ filterGroups: [] });
  });
  it('rejects when ACL denies', async () => {
    vi.mocked(aclMod.enforce).mockResolvedValueOnce(false);
    await expect(extendFilter(ctx, ['viewer'], { allowedFields: fields, currentGroups: [] })).rejects.toThrow(/ai_read_denied/);
  });
});

describe('explainRow', () => {
  it('returns a validated explanation', async () => {
    mockLlm({ summary: 'A row about Ana.', highlights: ['active'] });
    const out = await explainRow(ctx, ['admin'], { fields, row: { first_name: 'Ana' } });
    expect(out.summary).toBe('A row about Ana.');
  });
  it('rejects invalid output', async () => {
    mockLlm({ highlights: ['x'] }); // missing required `summary`
    await expect(explainRow(ctx, ['admin'], { fields, row: {} })).rejects.toThrow(/ai_invalid_response/);
  });
});
