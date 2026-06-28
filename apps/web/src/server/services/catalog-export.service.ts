import type { RequestContext } from '../http/context';
import { NotFoundError } from '../http/errors';
import { findAllCatalogs, findCatalogById } from '../repositories/catalog.repository';

const SUPPORTED_LOCALES = ['en', 'es', 'fr', 'pt', 'de', 'it', 'ar'];

export interface CatalogExportParams {
  catalogIds: string[];
  format: 'csv' | 'xlsx' | 'json';
  includeTranslations: boolean;
  includeHierarchy: boolean;
  includeInactive: boolean;
  includeMetadata: boolean;
  combined: boolean;
}

export interface CatalogExportData {
  catalogCode: string;
  catalogName: string;
  items: Array<Record<string, unknown>>;
}

type ExportResult = { data: string | Uint8Array; mimeType: string; fileName: string };

export async function exportCatalogs(
  ctx: RequestContext,
  params: CatalogExportParams,
): Promise<ExportResult> {
  const catalogs = await findAllCatalogs(ctx.prisma);
  const selectedCatalogs = catalogs.filter((c) => params.catalogIds.includes(c.id));

  if (selectedCatalogs.length === 0) throw new NotFoundError('No catalogs found');

  const exportData: CatalogExportData[] = [];

  for (const cat of selectedCatalogs) {
    const rawItems = await ctx.prisma.catalog_item.findMany({
      where: {
        catalogId: cat.id,
        softDelete: false,
        ...(params.includeInactive ? {} : { active: true }),
      },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      include: {
        parentItem: { select: { code: true, label: true } },
      },
    });

    const rows = rawItems.map((item) => {
      const itemAny = item as never as Record<string, unknown>;
      const row: Record<string, unknown> = {
        code: item.code,
      };

      if (params.includeTranslations) {
        const translations = itemAny.labelTranslations as Record<string, string> | null;
        for (const locale of SUPPORTED_LOCALES) {
          row[`label_${locale}`] = translations?.[locale] ?? '';
        }
      } else {
        row.label = item.label;
      }

      row.sort_order = item.sortOrder ?? 0;
      row.active = item.active;

      if (params.includeHierarchy) {
        const parent = item.parentItem as { code?: string } | null;
        row.parent_code = parent?.code ?? '';
      }

      if (params.includeMetadata) {
        row.id = item.id;
        row.created_at = item.createdAt?.toISOString() ?? '';
        row.updated_at = item.updatedAt;
      }

      return row;
    });

    exportData.push({
      catalogCode: cat.code,
      catalogName: cat.name ?? cat.code,
      items: rows,
    });
  }

  if (params.format === 'json') {
    const first = exportData[0];
    if (params.combined) {
      const json: Record<string, unknown> = {};
      for (const d of exportData) {
        json[d.catalogCode] = d.items;
      }
      return {
        data: JSON.stringify(json, null, 2),
        mimeType: 'application/json',
        fileName: 'catalogs-export.json',
      };
    }
    return {
      data: JSON.stringify(first?.items ?? [], null, 2),
      mimeType: 'application/json',
      fileName: `${first?.catalogCode ?? 'catalog'}-export.json`,
    };
  }

  if (params.format === 'xlsx') {
    return exportToXlsx(ctx, exportData, params);
  }

  return exportToCsv(ctx, exportData, params);
}

async function exportToXlsx(
  ctx: RequestContext,
  exportData: CatalogExportData[],
  params: CatalogExportParams,
): Promise<ExportResult> {
  const ExcelJS = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const headers = buildHeaders(params);

  // Define columns (which creates the bolded header row) BEFORE appending data.
  // Assigning `sheet.columns` AFTER `addRow` makes exceljs write the headers over
  // row 1, clobbering the first data row — the non-combined branch lost data.
  const columnDefs = headers.map((h) => ({ header: h, key: h, width: Math.max(h.length * 2, 15) }));

  if (params.combined) {
    for (const cat of exportData) {
      const sheet = workbook.addWorksheet(cat.catalogCode.slice(0, 31));
      sheet.columns = columnDefs;
      sheet.getRow(1).font = { bold: true };
      for (const row of cat.items) {
        sheet.addRow(headers.map((h) => row[h] ?? ''));
      }
    }
  } else {
    const first = exportData[0];
    if (!first) return { data: '', mimeType: 'text/csv', fileName: 'export.csv' };
    const sheet = workbook.addWorksheet(first.catalogCode.slice(0, 31));
    sheet.columns = columnDefs;
    sheet.getRow(1).font = { bold: true };
    for (const row of first.items) {
      sheet.addRow(headers.map((h) => row[h] ?? ''));
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const fileName = params.combined ? 'catalogs-export.xlsx' : `${exportData[0]?.catalogCode ?? 'catalog'}-export.xlsx`;
  return {
    data: new Uint8Array(buffer),
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    fileName,
  };
}

async function exportToCsv(
  ctx: RequestContext,
  exportData: CatalogExportData[],
  params: CatalogExportParams,
): Promise<ExportResult> {
  const headers = buildHeaders(params);

  if (params.combined) {
    let csv = '';
    for (const cat of exportData) {
      csv += `# Catalog: ${cat.catalogCode} - ${cat.catalogName}\n`;
      csv += headers.join(',') + '\n';
      for (const row of cat.items) {
        csv += headers.map((h) => {
          const val = row[h] ?? '';
          const str = String(val);
          return str.includes(',') || str.includes('"') || str.includes('\n') ? `"${str.replace(/"/g, '""')}"` : str;
        }).join(',') + '\n';
      }
      csv += '\n';
    }
    return { data: csv, mimeType: 'text/csv', fileName: 'catalogs-export.csv' };
  }

  const first = exportData[0];
  if (!first) return { data: '', mimeType: 'text/csv', fileName: 'export.csv' };
  const csv = headers.join(',') + '\n' +
    first.items.map((row) =>
      headers.map((h) => {
        const val = row[h] ?? '';
        const str = String(val);
        return str.includes(',') || str.includes('"') || str.includes('\n') ? `"${str.replace(/"/g, '""')}"` : str;
      }).join(','),
    ).join('\n');

  return { data: csv, mimeType: 'text/csv', fileName: `${first.catalogCode}-export.csv` };
}

function buildHeaders(params: CatalogExportParams): string[] {
  const headers = ['code'];

  if (params.includeTranslations) {
    for (const locale of SUPPORTED_LOCALES) {
      headers.push(`label_${locale}`);
    }
  } else {
    headers.push('label');
  }

  headers.push('sort_order', 'active');

  if (params.includeHierarchy) {
    headers.push('parent_code');
  }

  if (params.includeMetadata) {
    headers.push('id', 'created_at', 'updated_at');
  }

  return headers;
}
