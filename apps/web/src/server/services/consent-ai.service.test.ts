import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

const completeMock = vi.fn();
vi.mock('../ai/client', () => ({ llm: () => ({ complete: completeMock }) }));

import {
  aiAuditContent,
  aiDraftAgreement,
  aiImproveContent,
  aiTranslateContent,
} from './consent-ai.service';
import { BadRequestError, ForbiddenError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: { ai_prompt_log: { create: () => Promise.resolve() } } as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['editor'], officeIds: [] },
};

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  completeMock.mockReset();
});

describe('consent-ai.service', () => {
  it('enforces consent:*:write', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(aiDraftAgreement(ctx, { prompt: 'x'.repeat(20), lang: 'en' })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('aiDraftAgreement returns validated {title, content}', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    completeMock.mockResolvedValue({ text: JSON.stringify({ title: 'T', content: '<p>C</p>' }), model: 'm' });
    await expect(aiDraftAgreement(ctx, { prompt: 'draft this please', lang: 'en' })).resolves.toEqual({
      title: 'T',
      content: '<p>C</p>',
    });
  });

  it('throws BadRequestError on non-JSON output', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    completeMock.mockResolvedValue({ text: 'not json at all', model: 'm' });
    await expect(aiImproveContent(ctx, { content: 'x'.repeat(20), lang: 'en' })).rejects.toBeInstanceOf(BadRequestError);
  });

  it('aiTranslateContent strips code fences before parsing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    completeMock.mockResolvedValue({ text: '```json\n{"title":"Tt","content":"<p>x</p>"}\n```', model: 'm' });
    await expect(
      aiTranslateContent(ctx, { content: '<p>x</p>', sourceLang: 'en', targetLang: 'es' }),
    ).resolves.toEqual({ title: 'Tt', content: '<p>x</p>' });
  });

  it('aiAuditContent returns the compliance shape', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    completeMock.mockResolvedValue({ text: JSON.stringify({ compliant: true, issues: [], suggestions: [] }), model: 'm' });
    await expect(aiAuditContent(ctx, { content: 'x'.repeat(20) })).resolves.toEqual({
      compliant: true,
      issues: [],
      suggestions: [],
    });
  });
});
