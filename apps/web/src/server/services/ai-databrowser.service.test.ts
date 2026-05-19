// DataBrowser NL-filter sanitizer test. The contract under test is the
// strongest security property of the service: even if the LLM returns a
// JSON tree with fields outside the caller's whitelist, the service MUST
// strip them before returning.
//
// We mock the LLM client to return a hand-crafted "evil" response and check
// the service drops unknown fields silently (the prompt also instructs the
// LLM not to invent them, but we cannot rely on prompt compliance alone).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as aclMod from '../auth/acl';

const completeMock = vi.fn();
vi.mock('../ai/client', () => ({
  llm: () => ({ complete: completeMock }),
}));
vi.mock('../auth/acl', () => ({
  enforce: vi.fn(),
}));

import { nlFilter, smartColumns, smartSort } from './ai-databrowser.service';

const baseCtx = {
  requestId: 'test-req',
  ip: '127.0.0.1',
  prisma: {
    ai_prompt_log: { create: vi.fn().mockResolvedValue({}) },
  } as never,
  prismaReplica: null as never,
  redis: {} as never,
  qc: {} as never,
  logger: { child: () => ({ error: () => {}, info: () => {}, warn: () => {} }) } as never,
  user: { id: 'u-1', email: 'a@x.com', roles: ['admin'], officeIds: ['o-1'] },
};

beforeEach(() => {
  vi.mocked(aclMod.enforce).mockReset().mockResolvedValue(true);
});

function mockLlm(response: string) {
  completeMock.mockReset().mockResolvedValue({
    text: response,
    model: 'test-model',
    usage: { inputTokens: 0, outputTokens: 0 },
  });
}

describe('nlFilter sanitizer', () => {
  it('drops conditions referencing fields outside the whitelist', async () => {
    mockLlm(JSON.stringify({
      groups: [
        {
          operator: 'AND',
          conditions: [
            { field: 'first_name', op: 'contains', value: 'Jane' },
            { field: 'admin_password', op: 'eq', value: 'leak' }, // NOT allowed
            { field: 'gender_ct', op: 'eq', value: 'F' },
          ],
        },
      ],
    }));
    const out = await nlFilter(baseCtx, ['admin'], {
      question: 'female users named jane',
      allowedFields: [
        { name: 'first_name', type: 'text' },
        { name: 'gender_ct', type: 'enum' },
      ],
    });
    const allFields = out.groups.flatMap((g) => g.conditions.map((c) => c.field));
    expect(allFields).toContain('first_name');
    expect(allFields).toContain('gender_ct');
    expect(allFields).not.toContain('admin_password');
  });

  it('returns an empty result when every field is outside the whitelist', async () => {
    mockLlm(JSON.stringify({
      groups: [{
        operator: 'AND',
        conditions: [{ field: 'unknown', op: 'eq', value: 'x' }],
      }],
    }));
    const out = await nlFilter(baseCtx, ['admin'], {
      question: 'something',
      allowedFields: [{ name: 'first_name', type: 'text' }],
    });
    expect(out.groups).toEqual([]);
  });

  it('rejects invalid JSON output with BadRequestError', async () => {
    mockLlm('this is not json');
    await expect(
      nlFilter(baseCtx, ['admin'], {
        question: 'x',
        allowedFields: [{ name: 'first_name', type: 'text' }],
      }),
    ).rejects.toThrow(/ai_invalid_response/);
  });

  it('rejects when ACL denies', async () => {
    vi.mocked(aclMod.enforce).mockResolvedValueOnce(false);
    await expect(
      nlFilter(baseCtx, ['viewer'], {
        question: 'x',
        allowedFields: [{ name: 'first_name', type: 'text' }],
      }),
    ).rejects.toThrow(/ai_read_denied/);
  });
});

describe('smartColumns sanitizer', () => {
  it('drops keys outside the allowedColumns list', async () => {
    mockLlm(JSON.stringify({ show: ['first_name', 'evil_col'], hide: ['email'], reason: 'r' }));
    const out = await smartColumns(baseCtx, ['admin'], {
      intent: 'show names',
      allowedColumns: [
        { key: 'first_name', header: 'First name' },
        { key: 'email', header: 'Email' },
      ],
    });
    expect(out.show).toEqual(['first_name']);
    expect(out.hide).toEqual(['email']);
  });
});

describe('smartSort sanitizer', () => {
  it('returns null/null when the model suggests an unknown sort field', async () => {
    mockLlm(JSON.stringify({ field: 'evil_col', dir: 'desc', reason: 'made up' }));
    const out = await smartSort(baseCtx, ['admin'], {
      intent: 'newest first',
      sortableColumns: [{ key: 'created_at', header: 'Created' }],
    });
    expect(out.field).toBeNull();
    expect(out.dir).toBeNull();
  });

  it('passes through a valid sort suggestion', async () => {
    mockLlm(JSON.stringify({ field: 'created_at', dir: 'desc', reason: 'newest first' }));
    const out = await smartSort(baseCtx, ['admin'], {
      intent: 'newest first',
      sortableColumns: [{ key: 'created_at', header: 'Created' }],
    });
    expect(out.field).toBe('created_at');
    expect(out.dir).toBe('desc');
  });
});
