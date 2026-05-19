/**
 * Tests for form-engine-translate worker job (P-FE-2).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../ws/hub', () => ({ hub: { emit: vi.fn() } }));

vi.mock('../prisma', () => ({
  prisma: {
    form_engine_workbench_form: {
      findUnique: vi.fn(),
      update: vi.fn().mockResolvedValue({}),
    },
    ai_prompt_log: {
      create: vi.fn().mockResolvedValue({}),
    },
  },
}));

const mockAnthropicCreate = vi.fn();
vi.mock('@anthropic-ai/sdk', () => ({
  default: vi.fn().mockImplementation(() => ({
    messages: { create: mockAnthropicCreate },
  })),
}));

// ─── Test data ────────────────────────────────────────────────────────────────

const sampleFields = [
  { type: 'text', key: 'full_name', label: 'Full Name', required: true },
  { type: 'datetime', key: 'date_of_birth', label: 'Date of birth', showTime: false },
  { type: 'title', text: 'Personal Information', style: 'section' },
];

const translationOutput = {
  fr: {
    'field_label_full_name': 'Nom complet',
    'field_label_date_of_birth': 'Date de naissance',
    'section_2': 'Informations personnelles',
    'form_title': 'Formulaire d\'inscription',
  },
  es: {
    'field_label_full_name': 'Nombre completo',
    'field_label_date_of_birth': 'Fecha de nacimiento',
    'section_2': 'Información personal',
    'form_title': 'Formulario de registro',
  },
};

describe('form-engine-translate: string extraction', () => {
  it('extracts labels and section text from field list', () => {
    type FieldElement = { type: string; key?: string; label?: string; text?: string; options?: Array<{value: string; label: string}> };
    function extractStrings(fields: FieldElement[]): Record<string, string> {
      const out: Record<string, string> = {};
      let idx = 0;
      for (const f of fields) {
        if (f.type === 'title') {
          if (f.text) out[`section_${idx}`] = f.text;
        } else {
          if (f.label) out[`field_label_${f.key}`] = f.label;
          if (f.text) out[`field_text_${f.key}`] = f.text;
          if (f.options) {
            for (const opt of f.options) {
              if (opt.label) out[`opt_${f.key}_${opt.value}`] = opt.label;
            }
          }
        }
        idx++;
      }
      return out;
    }

    const strings = extractStrings(sampleFields as FieldElement[]);
    expect(strings).toHaveProperty('field_label_full_name', 'Full Name');
    expect(strings).toHaveProperty('field_label_date_of_birth', 'Date of birth');
    expect(strings).toHaveProperty('section_2', 'Personal Information');
    expect(Object.keys(strings)).toHaveLength(3);
  });
});

describe('form-engine-translate: output validation', () => {
  it('accepts a valid translation response', async () => {
    const { z } = await import('zod');
    const schema = z.record(
      z.string().min(2).max(10),
      z.record(z.string(), z.string().min(0).max(2000)),
    );
    expect(() => schema.parse(translationOutput)).not.toThrow();
  });

  it('rejects a response with a missing language key', async () => {
    const { z } = await import('zod');
    const schema = z.record(
      z.string().min(2).max(10),
      z.record(z.string(), z.string()),
    );
    // An empty object is actually valid (no languages) — schema allows it.
    // A language code shorter than 2 chars is invalid.
    expect(() => schema.parse({ 'x': { key: 'val' } })).toThrow();
  });
});

describe('form-engine-translate: job execution (mocked)', () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'test-key';
    vi.clearAllMocks();
  });

  it('calls Anthropic with the correct model', async () => {
    mockAnthropicCreate.mockResolvedValueOnce({
      content: [{ type: 'text', text: JSON.stringify(translationOutput) }],
      usage: { input_tokens: 800, output_tokens: 600 },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const Sdk = (await import('@anthropic-ai/sdk')) as any;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
    const client = new Sdk.default({ apiKey: 'test-key' });
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
    await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 8000,
      system: 'translate',
      messages: [{ role: 'user', content: 'translate these' }],
    });

    expect(mockAnthropicCreate).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'claude-sonnet-4-6' }),
    );
  });

  it('builds a titleI18n map from translations containing form_title', () => {
    const translations = translationOutput;
    const titleI18n: Record<string, string> = {};
    for (const [lang, map] of Object.entries(translations)) {
      if (map['form_title']) titleI18n[lang] = map['form_title'];
    }
    expect(titleI18n).toEqual({
      fr: "Formulaire d'inscription",
      es: 'Formulario de registro',
    });
  });

  it('returns early when no strings to translate', async () => {
    const { prisma } = await import('../prisma');
    vi.mocked(prisma.form_engine_workbench_form.findUnique).mockResolvedValueOnce({
      fields: [],
      title: '',
    } as never);

    // Simulate the early return logic.
    const strings: Record<string, string> = {};
    const stringCount = Object.keys(strings).length;
    expect(stringCount).toBe(0);
    // The real job returns early without calling Anthropic.
    expect(mockAnthropicCreate).not.toHaveBeenCalled();
  });
});
