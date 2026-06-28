import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./ai-client', () => ({
  callAi: vi.fn(),
  getAppContext: vi.fn().mockResolvedValue('ctx'),
}));
vi.mock('./prompts', () => ({
  lengthCheckPrompt: vi.fn(() => ({ system: 'sys', user: 'usr' })),
}));

import { CheckLengthsService } from './check-lengths.service';
import { callAi } from './ai-client';

function makeCtx() {
  const prisma = {
    translation_key: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn().mockResolvedValue({}) },
    translation_language: { findFirst: vi.fn() },
    translation_value: { findUnique: vi.fn() },
  };
  return {
    ctx: { prisma: prisma as never, logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never } as never,
    prisma,
  };
}

let h: ReturnType<typeof makeCtx>;
beforeEach(() => {
  vi.clearAllMocks();
  h = makeCtx();
});

// ── inferUiType ────────────────────────────────────────────────────────────────

describe('inferUiType', () => {
  it('returns body when the key does not exist', async () => {
    h.prisma.translation_key.findUnique.mockResolvedValue(null);
    await expect(new CheckLengthsService(h.ctx).inferUiType('k')).resolves.toBe('body');
  });

  it('returns the cached metadata type without calling the model', async () => {
    h.prisma.translation_key.findUnique.mockResolvedValue({
      id: 'k', keyPath: 'a.b', metadata: { inferredUiType: 'button' },
    });
    await expect(new CheckLengthsService(h.ctx).inferUiType('k')).resolves.toBe('button');
    expect(callAi).not.toHaveBeenCalled();
  });

  it('returns body when there is no base language', async () => {
    h.prisma.translation_key.findUnique.mockResolvedValue({ id: 'k', keyPath: 'a.b', metadata: {} });
    h.prisma.translation_language.findFirst.mockResolvedValue(null);
    await expect(new CheckLengthsService(h.ctx).inferUiType('k')).resolves.toBe('body');
  });

  it('returns body when the base value is empty', async () => {
    h.prisma.translation_key.findUnique.mockResolvedValue({ id: 'k', keyPath: 'a.b', metadata: {} });
    h.prisma.translation_language.findFirst.mockResolvedValue({ id: 'en', code: 'en' });
    h.prisma.translation_value.findUnique.mockResolvedValue({ value: '' });
    await expect(new CheckLengthsService(h.ctx).inferUiType('k')).resolves.toBe('body');
  });

  it('infers via the model and caches the result on metadata', async () => {
    h.prisma.translation_key.findUnique.mockResolvedValue({ id: 'k', keyPath: 'a.b', metadata: { other: 1 } });
    h.prisma.translation_language.findFirst.mockResolvedValue({ id: 'en', code: 'en' });
    h.prisma.translation_value.findUnique.mockResolvedValue({ value: 'Save' });
    vi.mocked(callAi).mockResolvedValue({ text: '', model: 'm', json: { inferredUiType: 'button', maxRatio: 1 } } as never);

    await expect(new CheckLengthsService(h.ctx).inferUiType('k')).resolves.toBe('button');
    expect(h.prisma.translation_key.update).toHaveBeenCalledWith({
      where: { id: 'k' },
      data: { metadata: { other: 1, inferredUiType: 'button' } },
    });
  });

  it('falls back to body when the model returns no json', async () => {
    h.prisma.translation_key.findUnique.mockResolvedValue({ id: 'k', keyPath: 'a.b', metadata: {} });
    h.prisma.translation_language.findFirst.mockResolvedValue({ id: 'en', code: 'en' });
    h.prisma.translation_value.findUnique.mockResolvedValue({ value: 'Save' });
    vi.mocked(callAi).mockResolvedValue({ text: '', model: 'm', json: null } as never);
    await expect(new CheckLengthsService(h.ctx).inferUiType('k')).resolves.toBe('body');
  });
});

// ── run ────────────────────────────────────────────────────────────────────────

describe('run', () => {
  it('returns empty when there is no base language', async () => {
    h.prisma.translation_language.findFirst.mockResolvedValue(null);
    await expect(new CheckLengthsService(h.ctx).run()).resolves.toEqual({ issues: [], totalAnalyzed: 0 });
  });

  it('flags warn/error per the inferred UI type ratio limits and counts analyzed', async () => {
    h.prisma.translation_language.findFirst.mockResolvedValue({ id: 'en', code: 'en' });
    // base 'OK' (len 2). For a 'button' (warn 1.3, error 1.6):
    //   es 'Aceptar' len 7 → ratio 3.5 → error
    //   fr 'Oui'     len 3 → ratio 1.5 → warn
    h.prisma.translation_key.findMany.mockResolvedValue([
      {
        id: 'k1', keyPath: 'btn.ok', metadata: { inferredUiType: 'button' },
        values: [
          { languageId: 'en', value: 'OK', language: { code: 'en', isActive: true } },
          { languageId: 'es', value: 'Aceptar', language: { code: 'es', isActive: true } },
          { languageId: 'fr', value: 'Oui', language: { code: 'fr', isActive: true } },
        ],
      },
    ]);
    const res = await new CheckLengthsService(h.ctx).run();
    expect(res.totalAnalyzed).toBe(2);
    expect(res.issues).toHaveLength(2);
    expect(res.issues).toContainEqual(
      expect.objectContaining({ lang: 'es', severity: 'error', inferredUiType: 'button' }),
    );
    expect(res.issues).toContainEqual(expect.objectContaining({ lang: 'fr', severity: 'warn' }));
  });

  it('skips keys without a base value, inactive langs, and empty values; no issue when under warn', async () => {
    h.prisma.translation_language.findFirst.mockResolvedValue({ id: 'en', code: 'en' });
    h.prisma.translation_key.findMany.mockResolvedValue([
      // No base value → whole key skipped.
      { id: 'k0', keyPath: 'x', metadata: {}, values: [{ languageId: 'es', value: 'Hola', language: { code: 'es', isActive: true } }] },
      // base present; one inactive lang (skipped), one empty (skipped), one short (no issue).
      {
        id: 'k1', keyPath: 'y', metadata: {}, // defaults to 'body' (warn 1.7)
        values: [
          { languageId: 'en', value: 'Hello world', language: { code: 'en', isActive: true } },
          { languageId: 'es', value: 'Hola', language: { code: 'es', isActive: false } },
          { languageId: 'fr', value: '', language: { code: 'fr', isActive: true } },
          { languageId: 'de', value: 'Hallo Welt', language: { code: 'de', isActive: true } },
        ],
      },
    ]);
    const res = await new CheckLengthsService(h.ctx).run();
    // Only 'de' is analyzed (es inactive, fr empty); ratio ~0.9 → no issue.
    expect(res.totalAnalyzed).toBe(1);
    expect(res.issues).toEqual([]);
  });
});
