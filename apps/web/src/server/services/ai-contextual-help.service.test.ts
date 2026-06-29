import { beforeEach, describe, expect, it, vi } from 'vitest';

const completeMock = vi.fn();
vi.mock('../ai/client', () => ({ llm: () => ({ complete: completeMock }) }));
vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
// No Langfuse in tests — exercise the `lf === null` branch in logPrompt.
vi.mock('../ai/langfuse', () => ({ getLangfuse: () => null }));

import * as acl from '../auth/acl';
import { getContextualHelp } from './ai-contextual-help.service';
import { BadRequestError, ForbiddenError } from '../http/errors';
import type { RequestContext } from '../http/context';

const logCreate = vi.fn().mockResolvedValue({});
const ctx = {
  prisma: { ai_prompt_log: { create: logCreate } } as never,
  logger: { info: vi.fn(), warn: vi.fn() } as never,
  user: { id: 'u1', officeIds: ['o1'] },
} as unknown as RequestContext;

const params = { module: 'beneficiaries', question: 'how do I add one?' };

function mockLlm(text: string) {
  completeMock.mockReset().mockResolvedValue({ text, model: 'm', usage: { inputTokens: 1, outputTokens: 2 } });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(acl.enforce).mockResolvedValue(true);
});

describe('getContextualHelp', () => {
  it('throws Forbidden when ACL denies', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(getContextualHelp(ctx, ['viewer'], params)).rejects.toBeInstanceOf(ForbiddenError);
    expect(completeMock).not.toHaveBeenCalled();
  });

  it('returns validated structured output for a JSON answer + writes a prompt log', async () => {
    mockLlm(JSON.stringify({ answer: 'Click New.', relatedActions: ['create'] }));
    const res = await getContextualHelp(ctx, ['admin'], params);
    expect(res).toEqual({ answer: 'Click New.', relatedActions: ['create'] });
    expect(logCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ feature: 'contextual-help', status: 'ok', userId: 'u1', officeId: 'o1' }),
    }));
  });

  it('extracts JSON out of a ```json fenced block', async () => {
    mockLlm('```json\n{"answer":"Fenced answer"}\n```');
    const res = await getContextualHelp(ctx, ['admin'], params);
    expect(res.answer).toBe('Fenced answer');
  });

  it('wraps a plain-text (non-JSON) reply, capped at 2000 chars', async () => {
    const long = 'x'.repeat(2500);
    mockLlm(long);
    const res = await getContextualHelp(ctx, ['admin'], params);
    expect(res.answer).toHaveLength(2000);
    expect(ctx.logger.warn).toHaveBeenCalled();
  });

  it('throws BadRequest when the JSON shape fails the output schema', async () => {
    // Valid JSON, but `answer` is the wrong type -> safeParse fails.
    mockLlm(JSON.stringify({ answer: 123 }));
    await expect(getContextualHelp(ctx, ['admin'], params)).rejects.toMatchObject({
      constructor: BadRequestError, code: 'ai_invalid_response',
    });
  });
});
