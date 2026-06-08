import { describe, it, expect, vi } from 'vitest';
import { generateQualityReport } from './data-import-ai-quality.service';
import type { ImportFieldDef } from '@ga10/shared/schemas/import-registry';

vi.mock('../ai/client', () => ({
  llm: () => ({
    complete: vi.fn().mockResolvedValue({
      text: JSON.stringify({
        completeness: { firstName: 1, lastName: 0.5, email: 1 },
        anomalies: [
          {
            field: 'email',
            type: 'wrong_format',
            count: 1,
            examples: ['bad-email'],
            suggestion: 'Use valid email format',
          },
        ],
        summary: 'Quality check passed with minor issues.',
      }),
      model: 'test-model',
      usage: { inputTokens: 50, outputTokens: 30 },
    }),
  }),
}));

vi.mock('../ai/env', () => ({ hasAiKey: () => true, aiEnv: { AI_MODEL: 'test-model' } }));

const fields: ImportFieldDef[] = [
  { name: 'firstName', label: 'First Name', type: 'string', required: true },
  { name: 'lastName', label: 'Last Name', type: 'string', required: true },
  { name: 'email', label: 'Email', type: 'string' },
];

describe('generateQualityReport', () => {
  it('returns a quality report with completeness and anomalies', async () => {
    const ctx = { prisma: { ai_prompt_log: { create: vi.fn().mockResolvedValue({}) } }, user: { id: 'u1', officeIds: ['o1'] }, logger: { warn: vi.fn() } } as any;
    const result = await generateQualityReport(ctx, {
      fileSample: [
        { firstName: 'Alice', lastName: 'Smith', email: 'alice@test.com' },
        { firstName: 'Bob', lastName: '', email: 'bob@test.com' },
      ],
      fields,
    });

    expect(result.completeness).toBeDefined();
    expect(typeof result.completeness.firstName).toBe('number');
    expect(Array.isArray(result.anomalies)).toBe(true);
    expect(typeof result.summary).toBe('string');
  });

  it('returns deterministic fallback for empty sample', async () => {
    const ctx = { prisma: { ai_prompt_log: { create: vi.fn() } }, logger: { warn: vi.fn() } } as any;
    const result = await generateQualityReport(ctx, { fileSample: [], fields: [] });
    expect(result.completeness).toBeDefined();
    expect(result.anomalies).toHaveLength(0);
    expect(result.summary).toContain('completeness only');
  });
});
