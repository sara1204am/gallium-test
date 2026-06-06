import { describe, it, expect, vi } from 'vitest';
import { heuristicAutoMap, normalizeHeaders } from './data-import-ai-helper.service';
import type { ImportFieldDef } from '@ga10/shared/schemas/import-registry';

vi.mock('../ai/client', () => ({
  llm: () => ({
    complete: vi.fn().mockResolvedValue({
      text: JSON.stringify({ firstName: 'First Name', lastName: 'Last Name' }),
      model: 'test-model',
      usage: { inputTokens: 10, outputTokens: 5 },
    }),
  }),
}));

vi.mock('../ai/env', () => ({ hasAiKey: () => true, aiEnv: { AI_MODEL: 'test-model' } }));

const fields: ImportFieldDef[] = [
  { name: 'firstName', label: 'First Name', type: 'string', required: true },
  { name: 'lastName', label: 'Last Name', type: 'string', required: true },
];

describe('heuristicAutoMap', () => {
  it('maps columns using normalized comparison', () => {
    const columns = ['First Name', 'Last Name'];
    const mapping = heuristicAutoMap(columns, fields);
    expect(mapping.firstName).toBe('First Name');
    expect(mapping.lastName).toBe('Last Name');
  });

  it('matches partial field names using first 4 chars', () => {
    const columns = ['firstname_value', 'lastname_value'];
    const mapping = heuristicAutoMap(columns, fields);
    expect(mapping.firstName).toBe('firstname_value');
    expect(mapping.lastName).toBe('lastname_value');
  });
});

describe('normalizeHeaders', () => {
  it('returns AI mapping when AI key is available', async () => {
    const ctx = { prisma: { ai_prompt_log: { create: vi.fn().mockResolvedValue({}) } }, user: { id: 'u1' }, logger: { warn: vi.fn() } } as any;
    const headers = ['First Name', 'Last Name'];
    const mapping = await normalizeHeaders(ctx, headers, fields, { firstName: 'Alice', lastName: 'Smith' });
    expect(mapping.firstName).toBe('First Name');
    expect(mapping.lastName).toBe('Last Name');
  });
});
