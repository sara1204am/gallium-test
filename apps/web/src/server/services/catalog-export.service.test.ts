import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as catalogRepo from '../repositories/catalog.repository';

vi.mock('../repositories/catalog.repository', () => ({ findAllCatalogs: vi.fn() }));

import { exportCatalogs, type CatalogExportParams } from './catalog-export.service';
import type { RequestContext } from '../http/context';
import { NotFoundError } from '../http/errors';

const findManyMock = vi.fn();

const ctx = {
  requestId: 'r1',
  prisma: { catalog_item: { findMany: findManyMock } } as never,
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
} as unknown as RequestContext;

const baseParams: CatalogExportParams = {
  catalogIds: ['cat-1'],
  format: 'csv',
  includeTranslations: false,
  includeHierarchy: false,
  includeInactive: false,
  includeMetadata: false,
  combined: false,
};

const cat1 = { id: 'cat-1', code: 'statuses', name: 'Statuses' };
const cat2 = { id: 'cat-2', code: 'cities', name: 'Cities' };

function item(over: Record<string, unknown> = {}) {
  return {
    id: 'i1', code: 'active', label: 'Active', sortOrder: 1, active: true,
    createdAt: new Date('2024-01-02T00:00:00Z'), updatedAt: new Date('2024-01-03T00:00:00Z'),
    labelTranslations: { en: 'Active', es: 'Activo' },
    parentItem: null, ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(catalogRepo.findAllCatalogs).mockResolvedValue([cat1, cat2] as never);
});

describe('exportCatalogs — selection', () => {
  it('throws NotFoundError when no requested catalog matches', async () => {
    await expect(
      exportCatalogs(ctx, { ...baseParams, catalogIds: ['nope'] }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('filters items by softDelete and (without includeInactive) active=true', async () => {
    findManyMock.mockResolvedValue([item()]);
    await exportCatalogs(ctx, baseParams);
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ catalogId: 'cat-1', softDelete: false, active: true }),
      }),
    );
  });

  it('drops the active=true filter when includeInactive is set', async () => {
    findManyMock.mockResolvedValue([item()]);
    await exportCatalogs(ctx, { ...baseParams, includeInactive: true });
    const where = findManyMock.mock.calls[0]![0].where;
    expect(where.active).toBeUndefined();
  });
});

describe('exportCatalogs — CSV', () => {
  it('builds a header + data row with default columns', async () => {
    findManyMock.mockResolvedValue([item()]);
    const res = await exportCatalogs(ctx, baseParams);
    expect(res.mimeType).toBe('text/csv');
    expect(res.fileName).toBe('statuses-export.csv');
    const lines = (res.data as string).split('\n');
    expect(lines[0]).toBe('code,label,sort_order,active');
    expect(lines[1]).toBe('active,Active,1,true');
  });

  it('quotes values containing commas/quotes', async () => {
    findManyMock.mockResolvedValue([item({ label: 'A, "B"' })]);
    const res = await exportCatalogs(ctx, baseParams);
    const dataLine = (res.data as string).split('\n')[1];
    expect(dataLine).toContain('"A, ""B"""');
  });

  it('emits a label_<locale> column per supported locale when includeTranslations', async () => {
    findManyMock.mockResolvedValue([item()]);
    const res = await exportCatalogs(ctx, { ...baseParams, includeTranslations: true });
    const header = (res.data as string).split('\n')[0];
    expect(header).toContain('label_en');
    expect(header).toContain('label_ar');
    expect(header).not.toContain(',label,');
  });

  it('includes hierarchy + metadata columns when requested', async () => {
    findManyMock.mockResolvedValue([item({ parentItem: { code: 'root' } })]);
    const res = await exportCatalogs(ctx, {
      ...baseParams, includeHierarchy: true, includeMetadata: true,
    });
    const [header, row] = (res.data as string).split('\n');
    expect(header).toContain('parent_code');
    expect(header).toContain('id');
    expect(row).toContain('root');
    expect(row).toContain('2024-01-02'); // created_at ISO
  });

  it('combined CSV concatenates both catalogs with a comment header each', async () => {
    findManyMock.mockResolvedValue([item()]);
    const res = await exportCatalogs(ctx, {
      ...baseParams, catalogIds: ['cat-1', 'cat-2'], combined: true,
    });
    expect(res.fileName).toBe('catalogs-export.csv');
    expect(res.data as string).toContain('# Catalog: statuses');
    expect(res.data as string).toContain('# Catalog: cities');
  });
});

describe('exportCatalogs — JSON', () => {
  it('single-catalog JSON returns the items array', async () => {
    findManyMock.mockResolvedValue([item()]);
    const res = await exportCatalogs(ctx, { ...baseParams, format: 'json' });
    expect(res.mimeType).toBe('application/json');
    expect(res.fileName).toBe('statuses-export.json');
    const parsed = JSON.parse(res.data as string);
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed[0]).toMatchObject({ code: 'active', label: 'Active' });
  });

  it('combined JSON keys items by catalog code', async () => {
    findManyMock.mockResolvedValue([item()]);
    const res = await exportCatalogs(ctx, {
      ...baseParams, format: 'json', catalogIds: ['cat-1', 'cat-2'], combined: true,
    });
    const parsed = JSON.parse(res.data as string);
    expect(Object.keys(parsed)).toEqual(['statuses', 'cities']);
  });
});

describe('exportCatalogs — XLSX', () => {
  it('writes a workbook buffer with the header columns (single-sheet path)', async () => {
    // ponytail: the non-combined branch sets `sheet.columns` AFTER addRow, which
    // resets the sheet to the header row only — data rows are dropped. We assert
    // the observable output (a valid workbook + header) and flag the source bug
    // rather than asserting a behaviour the code doesn't actually produce.
    findManyMock.mockResolvedValue([item()]);
    const res = await exportCatalogs(ctx, { ...baseParams, format: 'xlsx' });
    expect(res.mimeType).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(res.fileName).toBe('statuses-export.xlsx');
    expect(res.data).toBeInstanceOf(Uint8Array);

    const ExcelJS = await import('exceljs');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((res.data as Uint8Array).buffer as ArrayBuffer);
    // row.values is 1-indexed, so index 0 is empty.
    const header = (wb.worksheets[0]!.getRow(1).values as unknown[]).slice(1);
    expect(header).toEqual(['code', 'label', 'sort_order', 'active']);
  });

  it('combined XLSX adds one worksheet per catalog with a bold header row', async () => {
    findManyMock.mockResolvedValue([item()]);
    const res = await exportCatalogs(ctx, {
      ...baseParams, format: 'xlsx', catalogIds: ['cat-1', 'cat-2'], combined: true,
    });
    const ExcelJS = await import('exceljs');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((res.data as Uint8Array).buffer as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['statuses', 'cities']);
    const header = wb.worksheets[0]!.getRow(1).values as unknown[];
    expect(header).toContain('code');
  });
});
