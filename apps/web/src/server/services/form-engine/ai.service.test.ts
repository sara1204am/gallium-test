// biome-ignore-all lint/suspicious/noTemplateCurlyInString: literal ${ref} tokens are XLSForm expression syntax in fixtures
// Form Engine synchronous AI service tests (Phase 8a).
//
// The LLM client is mocked — NO live API calls. We assert the service:
//  - normalizes generate-schema output to the validators-nested element shape,
//  - parses the typed prompt outputs (expression / constraint message / translate),
//  - surfaces empty / malformed model output as ValidationError (clean 400s),
//  - logs spend to ai_prompt_log for each call.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const completeMock = vi.fn();
vi.mock('../../ai/client', () => ({
  llm: () => ({ complete: completeMock }),
}));

import {
  generateSchema,
  generateExpression,
  generateConstraintMessage,
  translateText,
  stripFence,
} from './ai.service';
import { ValidationError } from '../../http/errors';

const logCreate = vi.fn().mockResolvedValue({});
const baseCtx = {
  prisma: { ai_prompt_log: { create: logCreate } },
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
  user: { id: 'u-1', email: 'a@x.com', roles: ['admin'], officeIds: ['o-1'] },
} as never;

function mockLlm(text: string) {
  completeMock.mockReset().mockResolvedValue({
    text,
    model: 'test-model',
    usage: { inputTokens: 10, outputTokens: 5 },
  });
}

beforeEach(() => {
  logCreate.mockClear();
});

describe('stripFence', () => {
  it('removes ```json fences', () => {
    expect(stripFence('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(stripFence('{"a":1}')).toBe('{"a":1}');
  });
});

describe('generateSchema', () => {
  it('normalizes top-level required → validators.required', async () => {
    mockLlm(
      JSON.stringify({
        fields: [
          { type: 'title', text: 'Contact', style: 'section' },
          { type: 'text', key: 'full_name', label: 'Full name', required: true },
        ],
      }),
    );
    const out = await generateSchema(baseCtx, { description: 'a contact form', languages: ['en'] });
    expect(out.fields).toHaveLength(2);
    const leaf = out.fields[1] as { key: string; validators?: { required?: boolean }; required?: unknown };
    expect(leaf.key).toBe('full_name');
    // `required` was folded into validators (normalizeFieldElements).
    expect(leaf.validators?.required).toBe(true);
    expect(leaf.required).toBeUndefined();
    expect(logCreate).toHaveBeenCalledTimes(1);
  });

  it('throws ValidationError on empty model output', async () => {
    mockLlm('');
    await expect(
      generateSchema(baseCtx, { description: 'x', languages: ['en'] }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('throws ValidationError on non-JSON model output', async () => {
    mockLlm('not json at all');
    await expect(
      generateSchema(baseCtx, { description: 'x', languages: ['en'] }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('generateExpression', () => {
  it('parses the expression/explanation/confidence triple', async () => {
    mockLlm(
      JSON.stringify({
        expression: '${age} >= 18',
        explanation: 'Age must be at least 18.',
        confidence: 0.9,
      }),
    );
    const out = await generateExpression(baseCtx, {
      description: 'must be adult',
      expressionType: 'constraint',
      targetField: { key: 'age', label: 'Age', type: 'number' },
      otherFields: [],
    });
    expect(out.expression).toContain('>= 18');
    expect(out.confidence).toBe(0.9);
  });
});

describe('generateConstraintMessage', () => {
  it('returns a per-language message map', async () => {
    mockLlm(JSON.stringify({ en: 'Enter a value of 18 or more.', fr: 'Entrez 18 ou plus.' }));
    const out = await generateConstraintMessage(baseCtx, {
      constraint: '${age} >= 18',
      field: { key: 'age', label: 'Age', type: 'number' },
      languages: ['en', 'fr'],
    });
    expect(out.en).toBeTruthy();
    expect(out.fr).toBeTruthy();
  });
});

describe('translateText', () => {
  it('returns translations keyed by target language', async () => {
    mockLlm(JSON.stringify({ fr: 'Bonjour', es: 'Hola' }));
    const out = await translateText(baseCtx, {
      text: 'Hello',
      sourceLanguage: 'en',
      targetLanguages: ['fr', 'es'],
    });
    expect(out.fr).toBe('Bonjour');
    expect(out.es).toBe('Hola');
  });

  it('logs an error status when the LLM throws', async () => {
    completeMock.mockReset().mockRejectedValue(new Error('boom'));
    await expect(
      translateText(baseCtx, { text: 'Hi', sourceLanguage: 'en', targetLanguages: ['fr'] }),
    ).rejects.toThrow('boom');
    expect(logCreate).toHaveBeenCalledTimes(1);
    const logArg = logCreate.mock.calls[0]?.[0] as { data: { status: string } };
    expect(logArg.data.status).toBe('error');
  });
});
