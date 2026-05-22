import OpenAI from 'openai';
import { aiEnv } from '@/server/ai/env';
import type { ImportFieldDef } from '@ga10/shared/schemas/import-registry';

function getFieldNames(fields: ImportFieldDef[]): string[] {
  return fields.map((f) => f.name);
}

function autoMap(columns: string[], fields: ImportFieldDef[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const field of fields) {
    const fn = norm(field.name);
    const match = columns.find(
      (c) => norm(c) === fn || norm(c).includes(fn.slice(0, 4)),
    );
    if (match) mapping[field.name] = match;
  }
  return mapping;
}

export async function aiMapColumns(
  csvColumns: string[],
  fields: ImportFieldDef[],
): Promise<Record<string, string>> {
  const fieldNames = getFieldNames(fields);

  // Unified AI config (AI_KEY/AI_BASE_URL/AI_MODEL). Without a key, fall back
  // to the heuristic auto-mapper so imports keep working offline.
  if (!aiEnv.AI_KEY) {
    return autoMap(csvColumns, fields);
  }

  const client = new OpenAI({
    apiKey: aiEnv.AI_KEY,
    ...(aiEnv.AI_BASE_URL ? { baseURL: aiEnv.AI_BASE_URL } : {}),
  });
  const prompt = `Map CSV column names to target fields. Return a JSON object where keys are target field names and values are CSV column names. Only include fields you are ≥80% confident about. Target fields: ${fieldNames.join(', ')}. CSV columns: ${csvColumns.join(', ')}.`;

  const response = await client.chat.completions.create({
    model: aiEnv.AI_MODEL,
    messages: [{ role: 'user', content: prompt }],
    response_format: { type: 'json_object' },
    temperature: 0,
  });

  const raw = response.choices[0]?.message?.content ?? '{}';
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    const valid: Record<string, string> = {};
    for (const [field, col] of Object.entries(parsed)) {
      if (fieldNames.includes(field) && csvColumns.includes(col)) {
        valid[field] = col;
      }
    }
    return valid;
  } catch {
    return autoMap(csvColumns, fields);
  }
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
