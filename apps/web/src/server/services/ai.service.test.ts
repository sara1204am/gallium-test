import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as aiClient from '../ai/client';
import * as autoSuggestPrompts from '../ai/prompts/auto-suggest';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../ai/client', () => ({ llm: vi.fn() }));
vi.mock('../ai/prompts/auto-suggest', () => ({
  systemPrompt: 'sys',
  userPrompt: vi.fn().mockReturnValue('prompt'),
  outputSchema: { safeParse: vi.fn() },
}));

import { autoSuggest, translateStrings } from './ai.service';
import { BadRequestError, ForbiddenError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: { ai_prompt_log: { create: vi.fn().mockReturnValue(Promise.resolve()) } } as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: [] },
};

const roles = ['admin'];
const completeMock = vi.fn();

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  vi.mocked(aiClient.llm).mockReturnValue({ complete: completeMock } as never);
  completeMock.mockReset();
  vi.mocked(autoSuggestPrompts.outputSchema.safeParse).mockReset();
});

describe('ai.service — autoSuggest', () => {
  it('throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(autoSuggest(ctx, roles, { fieldKey: 'x', fieldType: 'text' })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws BadRequestError when LLM returns non-JSON', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    completeMock.mockResolvedValue({ text: 'not json at all', model: 'm', usage: {} });
    await expect(autoSuggest(ctx, roles, { fieldKey: 'x', fieldType: 'text' })).rejects.toBeInstanceOf(BadRequestError);
  });

  it('throws BadRequestError when schema validation fails', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    completeMock.mockResolvedValue({ text: '{"suggestions":[]}', model: 'm', usage: {} });
    vi.mocked(autoSuggestPrompts.outputSchema.safeParse).mockReturnValue({
      success: false,
      error: { flatten: () => ({}) },
    } as never);
    await expect(autoSuggest(ctx, roles, { fieldKey: 'x', fieldType: 'text' })).rejects.toBeInstanceOf(BadRequestError);
  });

  it('returns suggestions when LLM returns valid JSON', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    completeMock.mockResolvedValue({ text: '{"suggestions":["hello"]}', model: 'm', usage: {} });
    vi.mocked(autoSuggestPrompts.outputSchema.safeParse).mockReturnValue({
      success: true,
      data: { suggestions: ['hello'] },
    } as never);
    const result = await autoSuggest(ctx, roles, { fieldKey: 'x', fieldType: 'text' });
    expect(result.suggestions).toHaveLength(1);
  });

  it('strips PII keys before forwarding context to LLM', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    completeMock.mockResolvedValue({ text: '{"suggestions":[]}', model: 'm', usage: {} });
    vi.mocked(autoSuggestPrompts.outputSchema.safeParse).mockReturnValue({
      success: true,
      data: { suggestions: [] },
    } as never);
    await autoSuggest(ctx, roles, {
      fieldKey: 'x',
      fieldType: 'text',
      context: { name: 'Ana', password: 'secret123', ssn: '123' },
    });
    const callArg = vi.mocked(autoSuggestPrompts.userPrompt).mock.calls.at(-1)?.[0] as { context: Record<string, unknown> };
    expect(callArg.context).toHaveProperty('name');
    expect(callArg.context).not.toHaveProperty('password');
    expect(callArg.context).not.toHaveProperty('ssn');
  });
});

describe('ai.service — translateStrings', () => {
  it('throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      translateStrings(ctx, roles, { key: 'k', text: 'Hello', targetLocales: ['es'] }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws BadRequestError when LLM returns non-JSON', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    completeMock.mockResolvedValue({ text: 'not json', model: 'm', usage: {} });
    await expect(
      translateStrings(ctx, roles, { key: 'k', text: 'Hello', targetLocales: ['es'] }),
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  it('returns translations when LLM returns valid JSON', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    completeMock.mockResolvedValue({ text: '{"es":"Hola"}', model: 'm', usage: {} });
    const result = await translateStrings(ctx, roles, { key: 'k', text: 'Hello', targetLocales: ['es'] });
    expect(result.translations).toMatchObject({ es: 'Hola' });
  });
});
