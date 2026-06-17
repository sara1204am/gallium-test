import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';

const completeMock = vi.fn();
vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../ai/client', () => ({ llm: () => ({ complete: completeMock }) }));

import { suggestFormSchemaService } from './form-schema-suggest.service';
import { BadRequestError, ForbiddenError } from '../http/errors';

function makeCtx() {
  return {
    requestId: 'r1',
    ip: '1',
    prisma: { ai_prompt_log: { create: vi.fn().mockResolvedValue({}) } },
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn(), warn: vi.fn() } as never,
    user: { id: 'u1', email: 'a@b', roles: ['admin'], officeIds: [] },
  } as never;
}

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset().mockResolvedValue(true);
  completeMock.mockReset();
});

describe('suggestFormSchemaService', () => {
  it('forbidden without ai read', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(suggestFormSchemaService(makeCtx(), 'doc')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws on empty document', async () => {
    await expect(suggestFormSchemaService(makeCtx(), '   ')).rejects.toBeInstanceOf(BadRequestError);
  });

  it('parses a valid AI schema (even with surrounding prose)', async () => {
    completeMock.mockResolvedValue({
      model: 'm',
      usage: { inputTokens: 1, outputTokens: 1 },
      text: 'Here:\n{"title":"Intake","fields":[{"name":"full_name","label":"Full name","type":"text","required":true}]}',
    });
    const out = await suggestFormSchemaService(makeCtx(), 'Name: ___');
    expect(out.title).toBe('Intake');
    expect(out.fields[0]).toMatchObject({ name: 'full_name', type: 'text', required: true });
  });

  it('throws on invalid AI response', async () => {
    completeMock.mockResolvedValue({ model: 'm', usage: {}, text: 'no json here' });
    await expect(suggestFormSchemaService(makeCtx(), 'doc')).rejects.toBeInstanceOf(BadRequestError);
  });
});
