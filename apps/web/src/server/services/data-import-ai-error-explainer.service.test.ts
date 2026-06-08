import { describe, it, expect, vi } from 'vitest';
import { explainErrors } from './data-import-ai-error-explainer.service';
import type { ImportFieldDef } from '@ga10/shared/schemas/import-registry';

vi.mock('../ai/client', () => ({
  llm: () => ({
    complete: vi.fn().mockResolvedValue({
      text: JSON.stringify({
        explanations: [
          {
            pattern: 'email → invalid_email_format',
            affectedRows: 2,
            examples: [
              { rowIndex: 0, problematicValue: 'bad', explanation: 'Invalid email format on email' },
            ],
            fixableAutomatically: true,
            fixSuggestion: 'Trim and lowercase the value.',
          },
        ],
        overallSummary: '2 row(s) with errors across 1 pattern(s).',
      }),
      model: 'test-model',
      usage: { inputTokens: 30, outputTokens: 20 },
    }),
  }),
}));

vi.mock('../ai/env', () => ({ hasAiKey: () => true, aiEnv: { AI_MODEL: 'test-model' } }));

const fields: ImportFieldDef[] = [
  { name: 'firstName', label: 'First Name', type: 'string' },
  { name: 'email', label: 'Email', type: 'string', required: true },
];

describe('explainErrors', () => {
  it('returns grouped error explanations', async () => {
    const ctx = { prisma: { ai_prompt_log: { create: vi.fn().mockResolvedValue({}) } }, user: { id: 'u1', officeIds: ['o1'] }, logger: { warn: vi.fn() } } as any;
    const result = await explainErrors(ctx, {
      errors: [
        {
          rowIndex: 0,
          fieldErrors: [{ field: 'email', code: 'invalid_email_format', message: 'Invalid email format' }],
          rawRow: { email: 'bad' },
        },
        {
          rowIndex: 1,
          fieldErrors: [{ field: 'email', code: 'invalid_email_format', message: 'Invalid email format' }],
          rawRow: { email: 'wrong' },
        },
      ],
      fields,
    });

    expect(result.explanations).toBeInstanceOf(Array);
    expect(typeof result.overallSummary).toBe('string');
    expect(result.explanations.length).toBeGreaterThan(0);
  });

  it('returns empty for no errors', async () => {
    const ctx = { prisma: { ai_prompt_log: { create: vi.fn() } }, logger: { warn: vi.fn() } } as any;
    const result = await explainErrors(ctx, { errors: [], fields });
    expect(result.explanations).toHaveLength(0);
    expect(result.overallSummary).toBe('No errors to explain.');
  });
});
