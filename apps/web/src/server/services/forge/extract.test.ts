// Forge Stage 1 — extract tests.
//
// The contract under test:
//   1. Valid JSON on first attempt → returns extraction with attempts=1.
//   2. Invalid JSON → retry with the parse error in the next user prompt.
//   3. Zod failure → retry with the Zod issues in the next user prompt.
//   4. Cross-field invariant (enum without enumValues) is rejected even
//      when the rest of the schema validates.
//   5. After 3 failed attempts → BadRequestError.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestError } from '../../http/errors';

const completeMock = vi.fn();
vi.mock('../../ai/client', () => ({
  llm: () => ({ complete: completeMock }),
}));

import { extract } from './extract';

const baseCtx = {
  requestId: 'test-req',
  ip: '127.0.0.1',
  prisma: { ai_prompt_log: { create: vi.fn().mockResolvedValue({}) } } as never,
  prismaReplica: null as never,
  redis: {} as never,
  qc: {} as never,
  logger: { error: () => {}, info: () => {}, warn: () => {}, child: () => ({ error: () => {}, info: () => {}, warn: () => {} }) } as never,
  user: { id: 'u-1', email: 'a@x.com', roles: ['admin'], officeIds: ['*'] },
};

function mockLlmReply(text: string) {
  completeMock.mockResolvedValueOnce({ text, model: 'test-model', usage: { inputTokens: 0, outputTokens: 0 } });
}

const VALID_EXTRACTION = JSON.stringify({
  slug: 'volunteer',
  title: 'Volunteer',
  entityName: 'volunteer',
  fields: [
    { name: 'firstName', type: 'text', required: true },
    { name: 'email', type: 'email', required: false },
  ],
  confidence: 0.85,
});

beforeEach(() => {
  completeMock.mockReset();
});

describe('extract', () => {
  it('returns the extraction on a valid first reply', async () => {
    mockLlmReply(VALID_EXTRACTION);
    const result = await extract(baseCtx, 'Add a volunteer feature with first name and email.');
    expect(result.attempts).toBe(1);
    expect(result.extraction.entityName).toBe('volunteer');
    expect(result.extraction.fields).toHaveLength(2);
  });

  it('retries when the model returns non-JSON garbage', async () => {
    mockLlmReply('this is not json at all');
    mockLlmReply(VALID_EXTRACTION);
    const result = await extract(baseCtx, 'brief');
    expect(result.attempts).toBe(2);
  });

  it('retries when Zod validation fails (bad field name)', async () => {
    mockLlmReply(JSON.stringify({
      slug: 'volunteer',
      title: 'Volunteer',
      entityName: 'volunteer',
      fields: [{ name: 'First-Name!!', type: 'text' }], // invalid regex
      confidence: 0.7,
    }));
    mockLlmReply(VALID_EXTRACTION);
    const result = await extract(baseCtx, 'brief');
    expect(result.attempts).toBe(2);
  });

  it('rejects an enum field without enumValues even when JSON validates', async () => {
    mockLlmReply(JSON.stringify({
      slug: 'volunteer',
      title: 'Volunteer',
      entityName: 'volunteer',
      fields: [{ name: 'status', type: 'enum', required: true }], // missing enumValues
      confidence: 0.7,
    }));
    mockLlmReply(VALID_EXTRACTION);
    const result = await extract(baseCtx, 'brief');
    expect(result.attempts).toBe(2);
  });

  it('rejects a relation field without relationTarget', async () => {
    mockLlmReply(JSON.stringify({
      slug: 'volunteer',
      title: 'Volunteer',
      entityName: 'volunteer',
      fields: [{ name: 'officeId', type: 'relation' }],
      confidence: 0.7,
    }));
    mockLlmReply(VALID_EXTRACTION);
    const result = await extract(baseCtx, 'brief');
    expect(result.attempts).toBe(2);
  });

  it('throws BadRequestError after 3 failed attempts', async () => {
    mockLlmReply('garbage');
    mockLlmReply('still garbage');
    mockLlmReply('nope');
    await expect(extract(baseCtx, 'brief')).rejects.toBeInstanceOf(BadRequestError);
  });

  it('throws BadRequestError on empty brief without calling the LLM', async () => {
    await expect(extract(baseCtx, '   ')).rejects.toBeInstanceOf(BadRequestError);
    expect(completeMock).not.toHaveBeenCalled();
  });

  it('extracts JSON from a fenced code block in the reply', async () => {
    mockLlmReply('Here is the result:\n```json\n' + VALID_EXTRACTION + '\n```\n');
    const result = await extract(baseCtx, 'brief');
    expect(result.attempts).toBe(1);
    expect(result.extraction.slug).toBe('volunteer');
  });
});
