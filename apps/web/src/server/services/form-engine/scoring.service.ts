// REQ-35: scoring engine. Walks a form's submitted values and sums the
// `score` attached to each chosen option. The result is persisted alongside
// the rest of the response under `form_response.values.__score`.

import type { FormField, FormFieldOption } from '@ga10/shared';

export interface ScoringBand {
  min: number;
  max: number;
  label: string;
  color?: string;
}

export interface ScoringConfig {
  aggregation?: 'sum' | 'avg';
  bands?: ScoringBand[];
}

export interface ScoringResult {
  total: number;
  band: ScoringBand | null;
  rawCount: number;
}

function optionsOf(field: FormField): FormFieldOption[] {
  return (field.options ?? []) as FormFieldOption[];
}

function scoreForValue(field: FormField, raw: unknown): number {
  if (raw == null || raw === '') return 0;
  const options = optionsOf(field);
  // Rating field: raw value is the score itself.
  if (field.type === 'rating') {
    const n = typeof raw === 'number' ? raw : Number(raw);
    return Number.isFinite(n) ? n : 0;
  }
  const lookupByValue = (v: unknown): number => {
    const match = options.find((o) => {
      const c = o as Partial<{ value: string; code: string; uid: string }>;
      return c.value === v || c.code === v || c.uid === v;
    });
    const m = match as Partial<{ score?: number }> | undefined;
    return m?.score ?? 0;
  };
  if (Array.isArray(raw)) {
    return raw.reduce((sum, v) => sum + lookupByValue(v), 0);
  }
  // Matrix: object of rowKey -> optionUid | optionUid[]. Each picked column
  // contributes its score; the columns are stored on the field.ui.cols list.
  if (field.type === 'matrix' && raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const cols = (field.ui?.cols ?? []) as Array<{ key: string; score?: number }>;
    const colMap = new Map(cols.map((c) => [c.key, c.score ?? 0]));
    let sum = 0;
    for (const v of Object.values(raw as Record<string, unknown>)) {
      if (Array.isArray(v)) {
        for (const k of v) sum += colMap.get(String(k)) ?? 0;
      } else if (v != null) {
        sum += colMap.get(String(v)) ?? 0;
      }
    }
    return sum;
  }
  return lookupByValue(raw);
}

export function computeScore(
  fields: FormField[],
  values: Record<string, unknown>,
  config: ScoringConfig = {},
): ScoringResult {
  let total = 0;
  let count = 0;
  for (const f of fields) {
    const contribution = scoreForValue(f, values[f.name]);
    if (contribution !== 0) {
      total += contribution;
      count += 1;
    }
  }
  if (config.aggregation === 'avg' && count > 0) {
    total = total / count;
  }
  const band =
    config.bands?.find((b) => total >= b.min && total <= b.max) ?? null;
  return { total, band, rawCount: count };
}
