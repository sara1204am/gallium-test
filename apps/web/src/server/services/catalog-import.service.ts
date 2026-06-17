import type { RequestContext } from '../http/context';
import { BadRequestError, ConflictError } from '../http/errors';
import { parse } from 'csv-parse/sync';
import { findAllCatalogs, findCatalogById, createItem, updateItem, checkItemCodeExists, type CatalogItemRow } from '../repositories/catalog.repository';
import { catalogTranslateField } from './catalog-ai.service';
import { publishCatalogChanged } from './catalog.service';

const SUPPORTED_LOCALES = ['en', 'es', 'fr', 'pt', 'de', 'it', 'ar'];

export interface ImportRow {
  code: string;
  labelTranslations: Record<string, string>;
  sortOrder: number;
  active: boolean;
  parentCode?: string;
}

export interface ImportResult {
  success: boolean;
  totalRows: number;
  imported: number;
  skipped: number;
  errors: Array<{ row: number; message: string }>;
  warnings: Array<{ row: number; message: string }>;
}

export async function parseCatalogCSV(
  ctx: RequestContext,
  csvContent: string,
  catalogId: string,
  columnMapping: Record<string, string>,
): Promise<{
  rows: ImportRow[];
  errors: Array<{ row: number; message: string }>;
  detectedColumns: string[];
}> {
  const parsed: Record<string, string>[] = parse(csvContent, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    bom: true,
    relax_column_count: true,
  });

  const rows: ImportRow[] = [];
  const errors: Array<{ row: number; message: string }> = [];
  const detectedColumns = parsed.length > 0 ? Object.keys(parsed[0] ?? {}) : [];

  for (let i = 0; i < parsed.length; i++) {
    const record = parsed[i];
    if (!record) continue;
    const rowNum = i + 2;

    const codeKey = columnMapping.code;
    const code = codeKey ? (record[codeKey] ?? '').trim() : '';
    if (!code) {
      errors.push({ row: rowNum, message: 'Missing required field: code' });
      continue;
    }

    if (!/^[a-zA-Z0-9_-]+$/.test(code)) {
      errors.push({ row: rowNum, message: `Invalid code "${code}": only letters, numbers, hyphens, underscores` });
      continue;
    }

    const labelTranslations: Record<string, string> = {};
    for (const locale of SUPPORTED_LOCALES) {
      const mappedKey = `label_${locale}`;
      const sourceKey = columnMapping[mappedKey];
      if (sourceKey) {
        const val = record[sourceKey];
        if (val?.trim()) {
          labelTranslations[locale] = val.trim();
        }
      }
    }

    let parentCode: string | undefined;
    const pcKey = columnMapping.parent_code;
    if (pcKey) {
      const pcVal = record[pcKey];
      if (pcVal?.trim()) {
        parentCode = pcVal.trim();
      }
    }

    let sortOrder = i;
    const soKey = columnMapping.sort_order;
    if (soKey) {
      const soVal = record[soKey];
      if (soVal) {
        sortOrder = Number.parseInt(soVal, 10) || 0;
      }
    }

    let active = true;
    const actKey = columnMapping.active;
    if (actKey) {
      const actVal = record[actKey];
      if (actVal) {
        active = /^(true|yes|1|active|si|sí)$/i.test(actVal.trim());
      }
    }

    rows.push({
      code,
      labelTranslations,
      sortOrder,
      active,
      parentCode,
    });
  }

  return { rows, errors, detectedColumns };
}

export async function importCatalogItems(
  ctx: RequestContext,
  catalogId: string,
  rows: ImportRow[],
  opts: {
    updateExisting: boolean;
    aiTranslate: boolean;
    sourceLang?: string;
    dryRun: boolean;
  },
): Promise<ImportResult> {
  const catalog = await findCatalogById(ctx.prisma, catalogId);
  if (!catalog) throw new BadRequestError('catalog_not_found');

  const result: ImportResult = {
    success: true,
    totalRows: rows.length,
    imported: 0,
    skipped: 0,
    errors: [],
    warnings: [],
  };

  if (opts.dryRun) {
    for (const row of rows) {
      if (await checkItemCodeExists(ctx.prisma, catalogId, row.code)) {
        if (opts.updateExisting) {
          result.warnings.push({ row: result.totalRows, message: `Code "${row.code}" exists — will be updated` });
        } else {
          result.warnings.push({ row: result.totalRows, message: `Code "${row.code}" already exists — will be skipped` });
          result.skipped++;
          continue;
        }
      }
      result.imported++;
    }
    result.success = result.errors.length === 0;
    return result;
  }

  // Resolve parent codes to IDs
  const codeToId = new Map<string, string>();
  const existingItems = await ctx.prisma.catalog_item.findMany({
    where: { catalogId, softDelete: false },
    select: { id: true, code: true },
  });
  for (const item of existingItems) {
    codeToId.set(item.code, item.id);
  }

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;
    const rowNum = i + 2;

    try {
      const exists = codeToId.has(row.code);
      if (exists && !opts.updateExisting) {
        result.skipped++;
        continue;
      }

      let labelTranslations = row.labelTranslations;
      if (opts.aiTranslate && opts.sourceLang && Object.keys(labelTranslations).length <= 1) {
        const sourceText = labelTranslations[opts.sourceLang] ?? Object.values(labelTranslations)[0];
        if (sourceText) {
          try {
            const targetLocales = SUPPORTED_LOCALES.filter((l) => l !== opts.sourceLang);
            const aiResult = await catalogTranslateField(ctx, {
              text: sourceText,
              sourceLang: opts.sourceLang,
              targetLocales,
              field: 'label',
              context: `catalog:${catalog!.code}`,
            });
            labelTranslations = { ...labelTranslations, ...aiResult };
          } catch (e) {
            ctx.logger.warn({ err: e, code: row.code }, 'import: AI translate failed for item');
          }
        }
      }

      const label = labelTranslations['es']
        ?? labelTranslations['en']
        ?? Object.values(labelTranslations)[0]
        ?? null;

      if (exists) {
        const existingId = codeToId.get(row.code);
        if (existingId) {
          await updateItem(ctx.prisma, existingId, {
            label: label ?? undefined,
            labelTranslations,
            sortOrder: row.sortOrder,
            active: row.active,
          });
          result.imported++;
        }
      } else {
        const newItem = await createItem(ctx.prisma, {
          catalogId,
          code: row.code,
          label: label ?? undefined,
          labelTranslations,
          sortOrder: row.sortOrder,
        });
        codeToId.set(row.code, newItem.id);
        result.imported++;
      }
    } catch (e) {
      result.errors.push({ row: rowNum, message: e instanceof Error ? e.message : 'Unknown error' });
    }
  }

  // Resolve parent-child relationships (pass 2)
  for (const row of rows) {
    if (!row?.parentCode) continue;
    const childId = codeToId.get(row.code);
    const parentId = codeToId.get(row.parentCode);
    if (childId && parentId) {
      try {
        await updateItem(ctx.prisma, childId, { parentItemId: parentId });
      } catch (e) {
        ctx.logger.warn({ err: e, code: row.code, parentCode: row.parentCode }, 'import: failed to set parent');
        result.warnings.push({ row: rows.indexOf(row) + 2, message: `Could not set parent "${row.parentCode}"` });
      }
    } else {
      result.warnings.push({ row: rows.indexOf(row) + 2, message: `Parent "${row.parentCode}" not found for "${row.code}"` });
    }
  }

  result.success = result.errors.length === 0;
  ctx.qc.invalidate('catalog').catch((err: unknown) => ctx.logger.warn({ err }, 'qc.invalidate failed'));
  // A dry-run writes nothing, so don't make clients refetch.
  if (!opts.dryRun) {
    publishCatalogChanged(ctx, {
      catalogId,
      code: catalog.code,
      scope: catalog.officeId ?? 'global',
      reason: 'import',
    });
  }
  return result;
}

export function generateImportTemplate(): string {
  const header = ['code', 'sort_order', 'active', 'parent_code'];
  for (const locale of SUPPORTED_LOCALES) {
    header.push(`label_${locale}`);
  }
  return header.join(',') + '\ncomm,0,true,,' + SUPPORTED_LOCALES.map((l) => {
    const examples: Record<string, string> = {
      es: 'Comunicación', en: 'Communication', fr: 'Communication',
      pt: 'Comunicação', de: 'Kommunikation', it: 'Comunicazione', ar: 'اتصال',
    };
    return examples[l] ?? '';
  }).join(',') + '\n';
}

export function autoDetectColumnMapping(
  csvColumns: string[],
): Record<string, string> {
  const mapping: Record<string, string> = {};
  const patterns: Record<string, RegExp[]> = {
    code: [/^code$/i, /^codigo$/i, /^código$/i, /^id$/i],
    sort_order: [/^sort/i, /^order/i, /^orden$/i, /^position$/i],
    active: [/^active$/i, /^activo$/i, /^status$/i, /^enabled$/i],
    parent_code: [/^parent/i, /^padre/i, /^parent_code$/i, /^depend/i],
  };

  for (const col of csvColumns) {
    const trimmed = col.trim();

    // Check locale-specific label columns
    for (const locale of SUPPORTED_LOCALES) {
      const labelKey = `label_${locale}`;
      const labelPatterns = [
        new RegExp(`^label_${locale}$`, 'i'),
        new RegExp(`^${locale}_label$`, 'i'),
        new RegExp(`^nombre_${locale}$`, 'i'),
        new RegExp(`^name_${locale}$`, 'i'),
      ];
      if (labelPatterns.some((p) => p.test(trimmed))) {
        mapping[labelKey] = trimmed;
        break;
      }
    }

    // Check other known fields
    if (!Object.values(mapping).includes(trimmed)) {
      for (const [key, regexps] of Object.entries(patterns)) {
        if (regexps.some((r) => r.test(trimmed)) && !mapping[key]) {
          mapping[key] = trimmed;
          break;
        }
      }
    }
  }

  return mapping;
}
