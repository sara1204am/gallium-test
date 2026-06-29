import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as keysRepo from '@/server/repositories/translations/keys.repo';
import * as valuesRepo from '@/server/repositories/translations/values.repo';
import * as languagesRepo from '@/server/repositories/translations/languages.repo';
import * as historyRepo from '@/server/repositories/translations/history.repo';

// Mock the four repository modules at the boundary — the service is pure
// orchestration over them, so no Prisma/DB is ever touched.
vi.mock('@/server/repositories/translations/keys.repo', () => ({
  list: vi.fn(),
  getById: vi.fn(),
  getByKeyPath: vi.fn(),
  getByCode: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  removeMany: vi.fn(),
}));
vi.mock('@/server/repositories/translations/values.repo', () => ({
  upsert: vi.fn(),
  getByKeyAndLang: vi.fn(),
}));
vi.mock('@/server/repositories/translations/languages.repo', () => ({
  list: vi.fn(),
}));
vi.mock('@/server/repositories/translations/history.repo', () => ({
  create: vi.fn(),
}));

import { KeysService } from './keys.service';
import { BadRequestError, ConflictError, NotFoundError } from '@/server/http/errors';

// ─── Fakes ───────────────────────────────────────────────────────────────────

const LANGS = [
  { id: 'lang-en', code: 'en', isActive: true, isBase: true },
  { id: 'lang-es', code: 'es', isActive: true, isBase: false },
] as unknown as Awaited<ReturnType<typeof languagesRepo.list>>;

function fakeKeyRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'key-1',
    keyPath: 'common.save',
    code: 'COMMON_SAVE',
    description: null,
    isOrphaned: false,
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    values: [
      {
        value: 'Save',
        status: 'PUBLISHED',
        isAiGenerated: false,
        aiConfidence: null,
        needsReview: false,
        language: { code: 'en' },
      },
    ],
    ...overrides,
  };
}

// A prisma stub: transactions just run the callback with the same stub, and the
// base-language lookup + bulk findMany are configurable per-test.
function makeCtx() {
  const prisma = {
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
    translation_language: { findFirst: vi.fn() },
    translation_key: { findUnique: vi.fn(), findMany: vi.fn() },
  };
  return {
    requestId: 'test-req',
    prisma: prisma as never,
    user: { id: 'u1', email: 'e@e.com', roles: ['admin'], officeIds: ['o1'] },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
  } as never;
}

let ctx: ReturnType<typeof makeCtx>;
let prisma: { translation_language: { findFirst: ReturnType<typeof vi.fn> }; translation_key: { findUnique: ReturnType<typeof vi.fn>; findMany: ReturnType<typeof vi.fn> } };

beforeEach(() => {
  vi.clearAllMocks();
  ctx = makeCtx();
  prisma = (ctx as { prisma: typeof prisma }).prisma;
  vi.mocked(languagesRepo.list).mockResolvedValue(LANGS);
  // Default: base lang present, so assertBaseValuePresent enforces en value.
  prisma.translation_language.findFirst.mockResolvedValue({ id: 'lang-en', code: 'en', isBase: true });
});

// ─── list ──────────────────────────────────────────────────────────────────

describe('KeysService.list', () => {
  it('maps rows to ApiKey shape with computed status + namespace', async () => {
    vi.mocked(keysRepo.list).mockResolvedValue({ rows: [fakeKeyRow()], total: 1 } as never);
    const svc = new KeysService(ctx);
    const res = await svc.list({});
    expect(res.total).toBe(1);
    expect(res.page).toBe(1);
    expect(res.pageSize).toBe(25);
    expect(res.keys[0]).toMatchObject({
      id: 'key-1',
      keyPath: 'common.save',
      namespace: 'common',
      status: 'Incomplete', // en published but es missing
    });
    expect(res.keys[0]?.values.en?.value).toBe('Save');
  });

  it('applies the client-side status filter after computing the label', async () => {
    vi.mocked(keysRepo.list).mockResolvedValue({ rows: [fakeKeyRow()], total: 1 } as never);
    const svc = new KeysService(ctx);
    const res = await svc.list({ status: 'Complete' });
    // Row is Incomplete, so the Complete filter drops it (total still reflects repo count).
    expect(res.keys).toHaveLength(0);
  });

  it('honors custom page + pageSize', async () => {
    vi.mocked(keysRepo.list).mockResolvedValue({ rows: [], total: 0 } as never);
    const svc = new KeysService(ctx);
    const res = await svc.list({ page: 3, pageSize: 10 });
    expect(res).toMatchObject({ page: 3, pageSize: 10 });
    expect(keysRepo.list).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ page: 3, pageSize: 10 }));
  });
});

// ─── getById ─────────────────────────────────────────────────────────────────

describe('KeysService.getById', () => {
  it('returns the mapped key when found', async () => {
    vi.mocked(keysRepo.getById).mockResolvedValue(fakeKeyRow() as never);
    const svc = new KeysService(ctx);
    await expect(svc.getById('key-1')).resolves.toMatchObject({ id: 'key-1', code: 'COMMON_SAVE' });
  });

  it('throws NotFoundError when missing', async () => {
    vi.mocked(keysRepo.getById).mockResolvedValue(null as never);
    const svc = new KeysService(ctx);
    await expect(svc.getById('nope')).rejects.toMatchObject({
      constructor: NotFoundError,
      code: 'translation_key_not_found',
    });
  });
});

// ─── checkUnique ─────────────────────────────────────────────────────────────

describe('KeysService.checkUnique', () => {
  it('reports keyPath + code as free when nothing matches', async () => {
    vi.mocked(keysRepo.getByKeyPath).mockResolvedValue(null as never);
    vi.mocked(keysRepo.getByCode).mockResolvedValue(null as never);
    const svc = new KeysService(ctx);
    await expect(svc.checkUnique({ keyPath: 'a.b', code: 'A_B' })).resolves.toEqual({
      keyPathTaken: false,
      codeTaken: false,
    });
  });

  it('reports taken when a row exists', async () => {
    vi.mocked(keysRepo.getByKeyPath).mockResolvedValue({ id: 'other' } as never);
    vi.mocked(keysRepo.getByCode).mockResolvedValue({ id: 'other' } as never);
    const svc = new KeysService(ctx);
    await expect(svc.checkUnique({ keyPath: 'a.b', code: 'A_B' })).resolves.toEqual({
      keyPathTaken: true,
      codeTaken: true,
    });
  });

  it('ignores a row that is the excluded id (self)', async () => {
    vi.mocked(keysRepo.getByKeyPath).mockResolvedValue({ id: 'self' } as never);
    vi.mocked(keysRepo.getByCode).mockResolvedValue({ id: 'self' } as never);
    const svc = new KeysService(ctx);
    await expect(svc.checkUnique({ keyPath: 'a.b', code: 'A_B', excludeId: 'self' })).resolves.toEqual({
      keyPathTaken: false,
      codeTaken: false,
    });
  });
});

// ─── create ──────────────────────────────────────────────────────────────────

describe('KeysService.create', () => {
  const validInput = {
    keyPath: 'common.save',
    values: { en: { value: 'Save' }, es: { value: 'Guardar' } },
  };

  it('rejects an invalid keyPath (regex)', async () => {
    const svc = new KeysService(ctx);
    await expect(svc.create({ ...validInput, keyPath: 'bad path!' })).rejects.toMatchObject({
      constructor: BadRequestError,
      code: 'keypath_invalid',
    });
  });

  it('rejects when keyPath is already taken', async () => {
    vi.mocked(keysRepo.getByKeyPath).mockResolvedValue({ id: 'dup' } as never);
    vi.mocked(keysRepo.getByCode).mockResolvedValue(null as never);
    const svc = new KeysService(ctx);
    await expect(svc.create(validInput)).rejects.toMatchObject({
      constructor: ConflictError,
      code: 'keypath_taken',
    });
  });

  it('rejects when the derived code is taken', async () => {
    vi.mocked(keysRepo.getByKeyPath).mockResolvedValue(null as never);
    vi.mocked(keysRepo.getByCode).mockResolvedValue({ id: 'dup' } as never);
    const svc = new KeysService(ctx);
    await expect(svc.create(validInput)).rejects.toMatchObject({
      constructor: ConflictError,
      code: 'code_taken',
    });
  });

  it('rejects when the base-language (en) value is missing', async () => {
    vi.mocked(keysRepo.getByKeyPath).mockResolvedValue(null as never);
    vi.mocked(keysRepo.getByCode).mockResolvedValue(null as never);
    const svc = new KeysService(ctx);
    await expect(
      svc.create({ keyPath: 'common.save', values: { es: { value: 'Guardar' } } }),
    ).rejects.toMatchObject({ constructor: BadRequestError, code: 'base_value_required' });
  });

  it('creates the key, upserts each known-lang value as DRAFT, and writes audit rows', async () => {
    vi.mocked(keysRepo.getByKeyPath).mockResolvedValue(null as never);
    vi.mocked(keysRepo.getByCode).mockResolvedValue(null as never);
    vi.mocked(keysRepo.create).mockResolvedValue({ id: 'key-1' } as never);
    vi.mocked(keysRepo.getById).mockResolvedValue(fakeKeyRow() as never);

    const svc = new KeysService(ctx);
    const res = await svc.create(validInput);

    expect(res.id).toBe('key-1');
    // Derived code from keyPath.
    expect(keysRepo.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ keyPath: 'common.save', code: 'COMMON_SAVE', isOrphaned: false }),
    );
    // en + es values upserted as DRAFT.
    expect(valuesRepo.upsert).toHaveBeenCalledTimes(2);
    expect(valuesRepo.upsert).toHaveBeenCalledWith(
      expect.anything(),
      'key-1',
      'lang-en',
      expect.objectContaining({ value: 'Save', status: 'DRAFT' }),
    );
    // Per-lang CREATE rows + one top-level CREATE row.
    expect(historyRepo.create).toHaveBeenCalledTimes(3);
    expect(historyRepo.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ languageId: null, changeType: 'CREATE', newValue: 'common.save' }),
    );
  });

  it('silently ignores values for unknown language codes', async () => {
    vi.mocked(keysRepo.getByKeyPath).mockResolvedValue(null as never);
    vi.mocked(keysRepo.getByCode).mockResolvedValue(null as never);
    vi.mocked(keysRepo.create).mockResolvedValue({ id: 'key-1' } as never);
    vi.mocked(keysRepo.getById).mockResolvedValue(fakeKeyRow() as never);

    const svc = new KeysService(ctx);
    await svc.create({ keyPath: 'common.save', values: { en: { value: 'Save' }, xx: { value: '??' } } });
    // Only en is a known lang → one value upsert.
    expect(valuesRepo.upsert).toHaveBeenCalledTimes(1);
  });

  it('uses an explicit code over the derived one', async () => {
    vi.mocked(keysRepo.getByKeyPath).mockResolvedValue(null as never);
    vi.mocked(keysRepo.getByCode).mockResolvedValue(null as never);
    vi.mocked(keysRepo.create).mockResolvedValue({ id: 'key-1' } as never);
    vi.mocked(keysRepo.getById).mockResolvedValue(fakeKeyRow() as never);
    const svc = new KeysService(ctx);
    await svc.create({ ...validInput, code: 'CUSTOM' });
    expect(keysRepo.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ code: 'CUSTOM' }),
    );
  });
});

// ─── update ──────────────────────────────────────────────────────────────────

describe('KeysService.update', () => {
  it('throws NotFoundError when the key does not exist', async () => {
    vi.mocked(keysRepo.getById).mockResolvedValue(null as never);
    const svc = new KeysService(ctx);
    await expect(svc.update('nope', {})).rejects.toMatchObject({
      constructor: NotFoundError,
      code: 'translation_key_not_found',
    });
  });

  it('rejects an invalid new keyPath', async () => {
    vi.mocked(keysRepo.getById).mockResolvedValue(fakeKeyRow() as never);
    const svc = new KeysService(ctx);
    await expect(svc.update('key-1', { keyPath: 'bad path!' })).rejects.toMatchObject({
      constructor: BadRequestError,
      code: 'keypath_invalid',
    });
  });

  it('rejects a keyPath already taken by another key', async () => {
    vi.mocked(keysRepo.getById).mockResolvedValue(fakeKeyRow() as never);
    vi.mocked(keysRepo.getByKeyPath).mockResolvedValue({ id: 'other' } as never);
    const svc = new KeysService(ctx);
    await expect(svc.update('key-1', { keyPath: 'common.cancel' })).rejects.toMatchObject({
      constructor: ConflictError,
      code: 'keypath_taken',
    });
  });

  it('rejects a code already taken by another key', async () => {
    vi.mocked(keysRepo.getById).mockResolvedValue(fakeKeyRow() as never);
    vi.mocked(keysRepo.getByCode).mockResolvedValue({ id: 'other' } as never);
    const svc = new KeysService(ctx);
    await expect(svc.update('key-1', { code: 'TAKEN' })).rejects.toMatchObject({
      constructor: ConflictError,
      code: 'code_taken',
    });
  });

  it('rejects a stale optimistic-lock update (updatedAt mismatch)', async () => {
    vi.mocked(keysRepo.getById).mockResolvedValue(fakeKeyRow() as never);
    prisma.translation_key.findUnique.mockResolvedValue({ updatedAt: new Date('2026-01-02T00:00:00.000Z') });
    const svc = new KeysService(ctx);
    await expect(
      svc.update('key-1', { description: 'x' }, { expectedUpdatedAt: '2026-01-01T00:00:00.000Z' }),
    ).rejects.toMatchObject({ constructor: ConflictError, code: 'stale_update' });
  });

  it('passes the optimistic-lock check when updatedAt matches and writes the update', async () => {
    vi.mocked(keysRepo.getById).mockResolvedValue(fakeKeyRow() as never);
    prisma.translation_key.findUnique.mockResolvedValue({ updatedAt: new Date('2026-01-01T00:00:00.000Z') });
    const svc = new KeysService(ctx);
    await svc.update('key-1', { description: 'changed' }, { expectedUpdatedAt: '2026-01-01T00:00:00.000Z' });
    expect(keysRepo.update).toHaveBeenCalledWith(
      expect.anything(),
      'key-1',
      expect.objectContaining({ description: 'changed' }),
    );
  });

  it('skips a value write that is a no-op (same value as prior)', async () => {
    vi.mocked(keysRepo.getById).mockResolvedValue(fakeKeyRow() as never);
    vi.mocked(valuesRepo.getByKeyAndLang).mockResolvedValue({ value: 'Save', isAiGenerated: false } as never);
    const svc = new KeysService(ctx);
    await svc.update('key-1', { values: { en: { value: 'Save' } } });
    expect(valuesRepo.upsert).not.toHaveBeenCalled();
    // No per-lang history row written for an unchanged value.
    expect(historyRepo.create).not.toHaveBeenCalled();
  });

  it('writes a changed value as DRAFT with an UPDATE audit row', async () => {
    vi.mocked(keysRepo.getById).mockResolvedValue(fakeKeyRow() as never);
    vi.mocked(valuesRepo.getByKeyAndLang).mockResolvedValue({ value: 'Save', isAiGenerated: false } as never);
    const svc = new KeysService(ctx);
    await svc.update('key-1', { values: { en: { value: 'Store' } } });
    expect(valuesRepo.upsert).toHaveBeenCalledWith(
      expect.anything(),
      'key-1',
      'lang-en',
      expect.objectContaining({ value: 'Store', status: 'DRAFT' }),
    );
    expect(historyRepo.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ changeType: 'UPDATE', previousValue: 'Save', newValue: 'Store' }),
    );
  });

  it('rejects when a values update omits the required base-lang value', async () => {
    vi.mocked(keysRepo.getById).mockResolvedValue(fakeKeyRow() as never);
    const svc = new KeysService(ctx);
    await expect(svc.update('key-1', { values: { es: { value: 'Guardar' } } })).rejects.toMatchObject({
      constructor: BadRequestError,
      code: 'base_value_required',
    });
  });
});

// ─── delete / bulkDelete ─────────────────────────────────────────────────────

describe('KeysService.delete', () => {
  it('throws NotFoundError when missing', async () => {
    vi.mocked(keysRepo.getById).mockResolvedValue(null as never);
    const svc = new KeysService(ctx);
    await expect(svc.delete('nope')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('writes a DELETE audit row then removes the key', async () => {
    vi.mocked(keysRepo.getById).mockResolvedValue(fakeKeyRow() as never);
    const svc = new KeysService(ctx);
    await expect(svc.delete('key-1')).resolves.toBeUndefined();
    expect(historyRepo.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ changeType: 'DELETE', previousValue: 'common.save' }),
    );
    expect(keysRepo.remove).toHaveBeenCalledWith(expect.anything(), 'key-1');
  });
});

describe('KeysService.bulkDelete', () => {
  it('returns { deleted: 0 } for an empty id list without touching the DB', async () => {
    const svc = new KeysService(ctx);
    await expect(svc.bulkDelete([])).resolves.toEqual({ deleted: 0 });
    expect(keysRepo.removeMany).not.toHaveBeenCalled();
  });

  it('writes a DELETE row per found key and removes them all', async () => {
    prisma.translation_key.findMany.mockResolvedValue([
      { id: 'k1', keyPath: 'a.b', code: 'A_B' },
      { id: 'k2', keyPath: 'c.d', code: 'C_D' },
    ]);
    const svc = new KeysService(ctx);
    await expect(svc.bulkDelete(['k1', 'k2', 'missing'])).resolves.toEqual({ deleted: 2 });
    expect(historyRepo.create).toHaveBeenCalledTimes(2);
    expect(keysRepo.removeMany).toHaveBeenCalledWith(expect.anything(), ['k1', 'k2']);
  });
});
