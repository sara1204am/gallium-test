import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./ai-client', () => ({ getAppContext: vi.fn().mockResolvedValue('app-ctx') }));
vi.mock('./call-ai-json', () => ({ callAiJson: vi.fn() }));
vi.mock('./prompts', () => ({ translatePrompt: vi.fn(() => ({ system: 'sys', user: 'usr' })) }));

import { GenerateService } from './generate.service';
import { callAiJson } from './call-ai-json';
import { BadRequestError, NotFoundError } from '@/server/http/errors';

function makeCtx() {
  const tx = {
    translation_value: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({}),
    },
    translation_change: { create: vi.fn().mockResolvedValue({}) },
  };
  const prisma = {
    translation_key: { findUnique: vi.fn() },
    translation_language: { findFirst: vi.fn(), findUnique: vi.fn() },
    $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
  };
  return {
    ctx: {
      prisma: prisma as never,
      user: { id: 'u1', roles: ['admin'], email: 'e', officeIds: [] },
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    } as never,
    prisma,
    tx,
  };
}

let h: ReturnType<typeof makeCtx>;
const input = { keyId: 'k1', targetLang: 'es' };

beforeEach(() => {
  vi.clearAllMocks();
  h = makeCtx();
});

// Wire a happy-path key + langs + AI result.
function happyPath(aiResult = { translation: 'Hola', confidence: 0.9, notes: 'n' }) {
  h.prisma.translation_key.findUnique.mockResolvedValue({
    id: 'k1', keyPath: 'a.b', description: null,
    values: [{ languageId: 'en', value: 'Hi', language: { code: 'en' } }],
  });
  h.prisma.translation_language.findFirst.mockResolvedValue({ id: 'en', code: 'en', isBase: true });
  h.prisma.translation_language.findUnique.mockResolvedValue({ id: 'es', code: 'es' });
  vi.mocked(callAiJson).mockResolvedValue({ data: aiResult, text: '', model: 'gpt-x' } as never);
}

describe('generateOnly', () => {
  it('throws NotFoundError when the key is missing', async () => {
    h.prisma.translation_key.findUnique.mockResolvedValue(null);
    await expect(new GenerateService(h.ctx).generateOnly(input)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws when there is no base language', async () => {
    h.prisma.translation_key.findUnique.mockResolvedValue({ id: 'k1', keyPath: 'a.b', values: [] });
    h.prisma.translation_language.findFirst.mockResolvedValue(null);
    await expect(new GenerateService(h.ctx).generateOnly(input)).rejects.toMatchObject({
      constructor: BadRequestError, code: 'base_lang_missing',
    });
  });

  it('throws NotFoundError when the target lang is unknown', async () => {
    h.prisma.translation_key.findUnique.mockResolvedValue({ id: 'k1', keyPath: 'a.b', values: [] });
    h.prisma.translation_language.findFirst.mockResolvedValue({ id: 'en', code: 'en', isBase: true });
    h.prisma.translation_language.findUnique.mockResolvedValue(null);
    await expect(new GenerateService(h.ctx).generateOnly(input)).rejects.toMatchObject({
      constructor: NotFoundError, code: 'target_lang_not_found',
    });
  });

  it('throws when asked to translate to the base lang', async () => {
    h.prisma.translation_key.findUnique.mockResolvedValue({ id: 'k1', keyPath: 'a.b', values: [] });
    h.prisma.translation_language.findFirst.mockResolvedValue({ id: 'en', code: 'en', isBase: true });
    h.prisma.translation_language.findUnique.mockResolvedValue({ id: 'en', code: 'en' });
    await expect(new GenerateService(h.ctx).generateOnly({ keyId: 'k1', targetLang: 'en' })).rejects.toMatchObject({
      code: 'cannot_translate_to_base',
    });
  });

  it('throws when the base source value is missing', async () => {
    h.prisma.translation_key.findUnique.mockResolvedValue({
      id: 'k1', keyPath: 'a.b', values: [{ languageId: 'es', value: 'x', language: { code: 'es' } }],
    });
    h.prisma.translation_language.findFirst.mockResolvedValue({ id: 'en', code: 'en', isBase: true });
    h.prisma.translation_language.findUnique.mockResolvedValue({ id: 'es', code: 'es' });
    await expect(new GenerateService(h.ctx).generateOnly(input)).rejects.toMatchObject({
      code: 'source_value_missing',
    });
  });

  it('returns the translation + numeric confidence + model on the happy path', async () => {
    happyPath({ translation: 'Hola', confidence: 0.9, notes: 'n' });
    const res = await new GenerateService(h.ctx).generateOnly(input);
    expect(res).toEqual({ translation: 'Hola', confidence: 0.9, notes: 'n', model: 'gpt-x' });
  });

  it('coerces a missing confidence/notes to 0 / empty', async () => {
    happyPath({ translation: 'Hola' } as never);
    const res = await new GenerateService(h.ctx).generateOnly(input);
    expect(res).toMatchObject({ confidence: 0, notes: '' });
  });
});

describe('generateOneSync', () => {
  it('persists a DRAFT, flags needsReview on low confidence, and writes history', async () => {
    happyPath({ translation: 'Hola', confidence: 0.5, notes: 'n' }); // 0.5 < 0.85 → needsReview
    const res = await new GenerateService(h.ctx).generateOneSync(input);
    expect(res.translation).toBe('Hola');
    expect(h.tx.translation_value.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ status: 'DRAFT', isAiGenerated: true, needsReview: true }),
      }),
    );
    expect(h.tx.translation_change.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ changeType: 'AI_GENERATED', newValue: 'Hola' }) }),
    );
  });

  it('does not flag needsReview for high confidence', async () => {
    happyPath({ translation: 'Hola', confidence: 0.95, notes: '' });
    await new GenerateService(h.ctx).generateOneSync(input);
    expect(h.tx.translation_value.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ needsReview: false }) }),
    );
  });

  it('throws if the target lang vanishes before persistence', async () => {
    happyPath();
    // generateOnly resolves target lang once; the second lookup in generateOneSync returns null.
    h.prisma.translation_language.findUnique
      .mockResolvedValueOnce({ id: 'es', code: 'es' })
      .mockResolvedValueOnce(null);
    await expect(new GenerateService(h.ctx).generateOneSync(input)).rejects.toMatchObject({
      constructor: NotFoundError, code: 'target_lang_not_found',
    });
  });
});
