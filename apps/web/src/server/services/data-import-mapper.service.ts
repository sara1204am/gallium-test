import type { RequestContext } from '../http/context';
import { hasAiKey } from '@/server/ai/env';
import type { ImportFieldDef } from '@ga10/shared/schemas/import-registry';
import type { DataImportAiSettings } from '@ga10/shared/schemas/import-registry';
import { DEFAULT_AI_SETTINGS } from '@ga10/shared/schemas/import-registry';
import {
  heuristicAutoMap,
  normalizeHeaders as aiNormalizeHeaders,
} from './data-import-ai-helper.service';

export function autoMap(columns: string[], fields: ImportFieldDef[]): Record<string, string> {
  return heuristicAutoMap(columns, fields);
}

export interface AiMapOptions {
  settings?: DataImportAiSettings;
  sampleRow?: Record<string, string>;
}

export async function aiMapColumns(
  ctxOrColumns: RequestContext | string[],
  columnsOrFields?: string[] | ImportFieldDef[],
  fieldsOrOpts?: ImportFieldDef[] | AiMapOptions,
  maybeOpts?: AiMapOptions,
): Promise<Record<string, string>> {
  let ctx: RequestContext | undefined;
  let columns: string[];
  let fields: ImportFieldDef[];
  let opts: AiMapOptions;

  if (Array.isArray(ctxOrColumns)) {
    ctx = undefined;
    columns = ctxOrColumns;
    fields = (columnsOrFields as ImportFieldDef[]) ?? [];
    opts = (fieldsOrOpts as AiMapOptions | undefined) ?? {};
  } else {
    ctx = ctxOrColumns;
    columns = (columnsOrFields as string[]) ?? [];
    fields = (fieldsOrOpts as ImportFieldDef[]) ?? [];
    opts = maybeOpts ?? {};
  }

  const settings = opts.settings ?? DEFAULT_AI_SETTINGS;
  if (!settings.headerNormalization || !hasAiKey() || !ctx) {
    return autoMap(columns, fields);
  }
  return aiNormalizeHeaders(ctx, columns, fields, opts.sampleRow ?? {});
}

export function convertValue(raw: string, type: ImportFieldDef['type']): unknown {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  switch (type) {
    case 'number': {
      const n = Number(trimmed);
      return isNaN(n) ? trimmed : n;
    }
    case 'date': {
      const d = new Date(trimmed);
      return isNaN(d.getTime()) ? trimmed : d;
    }
    case 'boolean': {
      if (['true', '1', 'yes', 'y'].includes(trimmed.toLowerCase())) return true;
      if (['false', '0', 'no', 'n'].includes(trimmed.toLowerCase())) return false;
      return trimmed;
    }
    default:
      return trimmed;
  }
}

export function mapRowToEntity(
  rawData: Record<string, unknown>,
  mapping: Record<string, string>,
  fields: ImportFieldDef[],
): Record<string, unknown> {
  const result: Record<string, unknown> = { updatedAt: Date.now() };

  for (const field of fields) {
    const sourceCol = mapping[field.name];
    if (!sourceCol) continue;

    const val = rawData[sourceCol];
    if (val == null) continue;

    const strVal = String(val).trim();
    if (!strVal) continue;

    result[field.name] = convertValue(strVal, field.type);
  }

  return result;
}
