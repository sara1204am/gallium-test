import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as catalogRepo from '../repositories/catalog.repository';
import * as catalogAi from './catalog-ai.service';
import * as catalogSvc from './catalog.service';

// Mock at the module boundaries. `csv-parse/sync` is a pure, fast parser, so we
// leave it real and feed real CSV text.
vi.mock('../repositories/catalog.repository', () => ({
  findCatalogById: vi.fn(),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  checkItemCodeExists: vi.fn(),
}));
vi.mock('./catalog-ai.service', () => ({ catalogTranslateField: vi.fn() }));
vi.mock('./catalog.service', () => ({ publishCatalogChanged: vi.fn() }));

import {
  parseCatalogCSV,
  importCatalogItems,
  generateImportTemplate,
  autoDetectColumnMapping,
  type ImportRow,
} from './catalog-import.service';
import { BadRequestError } from '../http/errors';

function makeCtx() {
  return {
    requestId: 'test-req',
    prisma: {
      catalog_item: { findMany: vi.fn().mockResolvedValue([]) },
    } as never,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    qc: { invalidate: vi.fn().mockResolvedValue(undefined) } as never,
  } as never;
}

let ctx: ReturnType<typeof makeCtx>;

beforeEach(() => {
  vi.clearAllMocks();
  ctx = makeCtx();
});

// ─── parseCatalogCSV ─────────────────────────────────────────────────────────

describe('parseCatalogCSV', () => {
  const mapping = {
    code: 'code',
    label_en: 'label_en',
    label_es: 'label_es',
    sort_order: 'sort_order',
    active: 'active',
    parent_code: 'parent_code',
  };

  it('parses well-formed rows into ImportRow shape', async () => {
    const csv = [
      'code,label_en,label_es,sort_order,active,parent_code',
      'comm,Communication,Comunicación,5,true,',
      'sub,Sub,Subcomunicación,6,yes,comm',
    ].join('\n');
    const { rows, errors, detectedColumns } = await parseCatalogCSV(ctx, csv, 'cat-1', mapping);
    expect(errors).toEqual([]);
    expect(detectedColumns).toContain('code');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      code: 'comm',
      labelTranslations: { en: 'Communication', es: 'Comunicación' },
      sortOrder: 5,
      active: true,
      parentCode: undefined,
    });
    expect(rows[1]).toMatchObject({ code: 'sub', parentCode: 'comm', active: true });
  });

  it('flags a missing code (row number is 1-based + header offset)', async () => {
    const csv = 'code,label_en\n,OnlyLabel';
    const { rows, errors } = await parseCatalogCSV(ctx, csv, 'cat-1', mapping);
    expect(rows).toHaveLength(0);
    expect(errors).toEqual([{ row: 2, message: 'Missing required field: code' }]);
  });

  it('flags an invalid code (illegal characters)', async () => {
    const csv = 'code,label_en\nbad code!,Label';
    const { errors } = await parseCatalogCSV(ctx, csv, 'cat-1', mapping);
    expect(errors[0]?.message).toMatch(/Invalid code/);
  });

  it('defaults sortOrder to the row index and active to true when unmapped', async () => {
    const csv = 'code,label_en\nalpha,Alpha\nbeta,Beta';
    const { rows } = await parseCatalogCSV(ctx, csv, 'cat-1', { code: 'code', label_en: 'label_en' });
    expect(rows[0]).toMatchObject({ sortOrder: 0, active: true });
    expect(rows[1]).toMatchObject({ sortOrder: 1, active: true });
  });

  it('treats a non-truthy active value as false', async () => {
    const csv = 'code,active\nalpha,no';
    const { rows } = await parseCatalogCSV(ctx, csv, 'cat-1', { code: 'code', active: 'active' });
    expect(rows[0]?.active).toBe(false);
  });

  it('returns empty results for an empty CSV', async () => {
    const { rows, detectedColumns } = await parseCatalogCSV(ctx, '', 'cat-1', mapping);
    expect(rows).toEqual([]);
    expect(detectedColumns).toEqual([]);
  });
});

// ─── importCatalogItems ──────────────────────────────────────────────────────

const baseRows: ImportRow[] = [
  { code: 'comm', labelTranslations: { en: 'Communication', es: 'Comunicación' }, sortOrder: 0, active: true },
];

describe('importCatalogItems', () => {
  it('throws BadRequestError when the catalog is missing', async () => {
    vi.mocked(catalogRepo.findCatalogById).mockResolvedValue(null as never);
    await expect(importCatalogItems(ctx, 'cat-x', baseRows, {
      updateExisting: false, aiTranslate: false, dryRun: false,
    })).rejects.toMatchObject({ constructor: BadRequestError, code: 'catalog_not_found' });
  });

  it('dry-run counts new items as imported and writes nothing', async () => {
    vi.mocked(catalogRepo.findCatalogById).mockResolvedValue({ code: 'c', officeId: null } as never);
    vi.mocked(catalogRepo.checkItemCodeExists).mockResolvedValue(false);
    const res = await importCatalogItems(ctx, 'cat-1', baseRows, {
      updateExisting: false, aiTranslate: false, dryRun: true,
    });
    expect(res).toMatchObject({ success: true, totalRows: 1, imported: 1, skipped: 0 });
    expect(catalogRepo.createItem).not.toHaveBeenCalled();
    expect(catalogSvc.publishCatalogChanged).not.toHaveBeenCalled();
  });

  it('dry-run warns + skips an existing code when updateExisting is false', async () => {
    vi.mocked(catalogRepo.findCatalogById).mockResolvedValue({ code: 'c', officeId: null } as never);
    vi.mocked(catalogRepo.checkItemCodeExists).mockResolvedValue(true);
    const res = await importCatalogItems(ctx, 'cat-1', baseRows, {
      updateExisting: false, aiTranslate: false, dryRun: true,
    });
    expect(res.skipped).toBe(1);
    expect(res.imported).toBe(0);
    expect(res.warnings[0]?.message).toMatch(/already exists/);
  });

  it('creates a new item, invalidates cache, and publishes the change event', async () => {
    vi.mocked(catalogRepo.findCatalogById).mockResolvedValue({ code: 'cat-code', officeId: 'off-1' } as never);
    (ctx as { prisma: { catalog_item: { findMany: ReturnType<typeof vi.fn> } } }).prisma.catalog_item.findMany.mockResolvedValue([]);
    vi.mocked(catalogRepo.createItem).mockResolvedValue({ id: 'item-1' } as never);
    const res = await importCatalogItems(ctx, 'cat-1', baseRows, {
      updateExisting: false, aiTranslate: false, dryRun: false,
    });
    expect(res.imported).toBe(1);
    // label prefers es, then en.
    expect(catalogRepo.createItem).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ catalogId: 'cat-1', code: 'comm', label: 'Comunicación' }),
    );
    expect(catalogSvc.publishCatalogChanged).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({ catalogId: 'cat-1', code: 'cat-code', scope: 'off-1', reason: 'import' }),
    );
  });

  it('skips an existing item when updateExisting is false', async () => {
    vi.mocked(catalogRepo.findCatalogById).mockResolvedValue({ code: 'c', officeId: null } as never);
    (ctx as { prisma: { catalog_item: { findMany: ReturnType<typeof vi.fn> } } }).prisma.catalog_item.findMany.mockResolvedValue([
      { id: 'existing-1', code: 'comm' },
    ]);
    const res = await importCatalogItems(ctx, 'cat-1', baseRows, {
      updateExisting: false, aiTranslate: false, dryRun: false,
    });
    expect(res.skipped).toBe(1);
    expect(res.imported).toBe(0);
    expect(catalogRepo.createItem).not.toHaveBeenCalled();
    expect(catalogRepo.updateItem).not.toHaveBeenCalled();
  });

  it('updates an existing item when updateExisting is true', async () => {
    vi.mocked(catalogRepo.findCatalogById).mockResolvedValue({ code: 'c', officeId: null } as never);
    (ctx as { prisma: { catalog_item: { findMany: ReturnType<typeof vi.fn> } } }).prisma.catalog_item.findMany.mockResolvedValue([
      { id: 'existing-1', code: 'comm' },
    ]);
    const res = await importCatalogItems(ctx, 'cat-1', baseRows, {
      updateExisting: true, aiTranslate: false, dryRun: false,
    });
    expect(res.imported).toBe(1);
    expect(catalogRepo.updateItem).toHaveBeenCalledWith(
      expect.anything(),
      'existing-1',
      expect.objectContaining({ label: 'Comunicación', active: true }),
    );
  });

  it('records an error (does not throw) when createItem fails for a row', async () => {
    vi.mocked(catalogRepo.findCatalogById).mockResolvedValue({ code: 'c', officeId: null } as never);
    (ctx as { prisma: { catalog_item: { findMany: ReturnType<typeof vi.fn> } } }).prisma.catalog_item.findMany.mockResolvedValue([]);
    vi.mocked(catalogRepo.createItem).mockRejectedValue(new Error('db boom'));
    const res = await importCatalogItems(ctx, 'cat-1', baseRows, {
      updateExisting: false, aiTranslate: false, dryRun: false,
    });
    expect(res.success).toBe(false);
    expect(res.errors[0]).toMatchObject({ row: 2, message: 'db boom' });
  });

  it('calls the AI translator when aiTranslate + sourceLang are set and labels are sparse', async () => {
    vi.mocked(catalogRepo.findCatalogById).mockResolvedValue({ code: 'c', officeId: null } as never);
    (ctx as { prisma: { catalog_item: { findMany: ReturnType<typeof vi.fn> } } }).prisma.catalog_item.findMany.mockResolvedValue([]);
    vi.mocked(catalogRepo.createItem).mockResolvedValue({ id: 'item-1' } as never);
    vi.mocked(catalogAi.catalogTranslateField).mockResolvedValue({ es: 'Hola', fr: 'Bonjour' } as never);
    const sparseRows: ImportRow[] = [{ code: 'greet', labelTranslations: { en: 'Hello' }, sortOrder: 0, active: true }];
    const res = await importCatalogItems(ctx, 'cat-1', sparseRows, {
      updateExisting: false, aiTranslate: true, sourceLang: 'en', dryRun: false,
    });
    expect(catalogAi.catalogTranslateField).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({ text: 'Hello', sourceLang: 'en', field: 'label' }),
    );
    expect(res.imported).toBe(1);
  });

  it('swallows an AI-translate failure and still imports the row', async () => {
    vi.mocked(catalogRepo.findCatalogById).mockResolvedValue({ code: 'c', officeId: null } as never);
    (ctx as { prisma: { catalog_item: { findMany: ReturnType<typeof vi.fn> } } }).prisma.catalog_item.findMany.mockResolvedValue([]);
    vi.mocked(catalogRepo.createItem).mockResolvedValue({ id: 'item-1' } as never);
    vi.mocked(catalogAi.catalogTranslateField).mockRejectedValue(new Error('ai down'));
    const sparseRows: ImportRow[] = [{ code: 'greet', labelTranslations: { en: 'Hello' }, sortOrder: 0, active: true }];
    const res = await importCatalogItems(ctx, 'cat-1', sparseRows, {
      updateExisting: false, aiTranslate: true, sourceLang: 'en', dryRun: false,
    });
    expect(res.imported).toBe(1);
    expect((ctx as { logger: { warn: ReturnType<typeof vi.fn> } }).logger.warn).toHaveBeenCalled();
  });

  it('resolves parent-child relationships in pass 2', async () => {
    vi.mocked(catalogRepo.findCatalogById).mockResolvedValue({ code: 'c', officeId: null } as never);
    (ctx as { prisma: { catalog_item: { findMany: ReturnType<typeof vi.fn> } } }).prisma.catalog_item.findMany.mockResolvedValue([]);
    vi.mocked(catalogRepo.createItem)
      .mockResolvedValueOnce({ id: 'parent-id' } as never)
      .mockResolvedValueOnce({ id: 'child-id' } as never);
    const rows: ImportRow[] = [
      { code: 'parent', labelTranslations: { en: 'P' }, sortOrder: 0, active: true },
      { code: 'child', labelTranslations: { en: 'C' }, sortOrder: 1, active: true, parentCode: 'parent' },
    ];
    await importCatalogItems(ctx, 'cat-1', rows, { updateExisting: false, aiTranslate: false, dryRun: false });
    expect(catalogRepo.updateItem).toHaveBeenCalledWith(
      expect.anything(),
      'child-id',
      { parentItemId: 'parent-id' },
    );
  });

  it('warns when a parentCode cannot be resolved', async () => {
    vi.mocked(catalogRepo.findCatalogById).mockResolvedValue({ code: 'c', officeId: null } as never);
    (ctx as { prisma: { catalog_item: { findMany: ReturnType<typeof vi.fn> } } }).prisma.catalog_item.findMany.mockResolvedValue([]);
    vi.mocked(catalogRepo.createItem).mockResolvedValue({ id: 'child-id' } as never);
    const rows: ImportRow[] = [
      { code: 'orphan', labelTranslations: { en: 'O' }, sortOrder: 0, active: true, parentCode: 'ghost' },
    ];
    const res = await importCatalogItems(ctx, 'cat-1', rows, { updateExisting: false, aiTranslate: false, dryRun: false });
    expect(res.warnings.some((w) => /Parent "ghost" not found/.test(w.message))).toBe(true);
  });
});

// ─── generateImportTemplate ──────────────────────────────────────────────────

describe('generateImportTemplate', () => {
  it('emits a header with the fixed columns + a label_<locale> column per supported locale', () => {
    const tpl = generateImportTemplate();
    const header = tpl.split('\n')[0]?.split(',') ?? [];
    expect(header.slice(0, 4)).toEqual(['code', 'sort_order', 'active', 'parent_code']);
    for (const loc of ['en', 'es', 'fr', 'pt', 'de', 'it', 'ar']) {
      expect(header).toContain(`label_${loc}`);
    }
    // Includes a sample data row.
    expect(tpl.split('\n')[1]).toMatch(/^comm,/);
  });
});

// ─── autoDetectColumnMapping ─────────────────────────────────────────────────

describe('autoDetectColumnMapping', () => {
  it('maps canonical English headers', () => {
    const m = autoDetectColumnMapping(['code', 'sort_order', 'active', 'parent_code', 'label_en']);
    expect(m).toMatchObject({
      code: 'code',
      sort_order: 'sort_order',
      active: 'active',
      parent_code: 'parent_code',
      label_en: 'label_en',
    });
  });

  it('maps Spanish + alternate header spellings', () => {
    const m = autoDetectColumnMapping(['codigo', 'orden', 'activo', 'padre', 'nombre_es']);
    expect(m).toMatchObject({
      code: 'codigo',
      sort_order: 'orden',
      active: 'activo',
      parent_code: 'padre',
      label_es: 'nombre_es',
    });
  });

  it('matches the <locale>_label and name_<locale> label variants', () => {
    const m = autoDetectColumnMapping(['en_label', 'name_fr']);
    expect(m).toMatchObject({ label_en: 'en_label', label_fr: 'name_fr' });
  });

  it('does not reuse a column already claimed by a label mapping', () => {
    // 'code' should map to code; an unrelated column stays unmapped.
    const m = autoDetectColumnMapping(['code', 'unrelated']);
    expect(m.code).toBe('code');
    expect(Object.values(m)).not.toContain('unrelated');
  });
});
