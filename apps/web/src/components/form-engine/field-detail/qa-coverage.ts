// Form Engine — per-field QA-coverage logic.
//
// FE-5 (field-detail panel). Folds the FORM_QA_RULES (innovation I6 / D01–D08) MUST/SHOULD/NICE rule-coverage layer onto Form
// Engine leaf fields. The QA panel becomes a tab of the field-detail panel
// (PLAN §2.2, §10).
//
// Sentinels (canonical, FORM_QA_RULES "Sentinels"):
//   - concrete value  → declared with that value
//   - "none"          → declared as "intentionally no rule"
//   - "auto"          → declared as "compute dynamically at QA time"
//   - key missing     → undeclared (the ONLY thing that lowers the %)
//
// The `qa` block is authoring-only metadata. FE-0's `LeafField` does not
// carry it on the wire; the editor keeps it as a parallel per-field record
// keyed by field `uid`. FOLLOW-UP: persisting the `qa` block is a deferred
// enhancement of the FORM_QA_RULES integration (see FormEngineEditor).

import type { FormEngineFieldType, LeafField } from '@ga10/shared';

/** A QA slot value — a concrete literal or one of the two sentinels. */
export type QaSlotValue = string | number | boolean | 'none' | 'auto';

/** The three QA tiers. */
export type QaTier = 'must' | 'should' | 'nice';

/** The `qa` block stored per field (mirrors FORM_QA_RULES "Schema"). */
export interface QaBlock {
  must: Record<string, QaSlotValue>;
  should: Record<string, QaSlotValue>;
  nice: Record<string, QaSlotValue>;
}

/** An empty QA block — all slots undeclared. */
export function emptyQaBlock(): QaBlock {
  return { must: {}, should: {}, nice: {} };
}

/**
 * Required MUST slots per Form Engine field type (FORM_QA_RULES "Taxonomy").
 * `message`/`calculate`/`hidden` are layout/non-input — exempt from MUST.
 */
const MUST_SLOTS_BY_TYPE: Record<FormEngineFieldType, string[]> = {
  text: ['maxLength', 'pattern'],
  textarea: ['maxLength'],
  number: ['min', 'max', 'step'],
  select: ['optionsSource', 'requiresNonEmpty'],
  multiselect: ['optionsSource', 'minSelections', 'maxSelections'],
  radio: ['optionsSource', 'requiresNonEmpty'],
  // `checkbox` is a single boolean opt-in — no MUST beyond cross-cutting
  // rules (FORM_QA_RULES `boolean` row: "auto-pass at MUST tier").
  checkbox: [],
  datetime: ['min', 'max'],
  upload: ['maxSizeMB', 'acceptedMimeTypes'],
  rating: ['min', 'max'],
  editor: ['maxLength'],
  message: [],
  calculate: [],
  hidden: [],
};

/** Cross-cutting MUST slots that apply to every non-layout field. */
const CROSS_CUTTING_MUST = ['requiredDecided', 'labelTranslations', 'keyConvention'];

/** Required SHOULD slots — uniform across all field types. */
const SHOULD_SLOTS = ['hint', 'placeholder', 'default', 'errorText', 'relevantExpr'];

/** Required NICE slots — uniform across all field types. */
const NICE_SLOTS = ['groupedWith', 'displayWidth', 'accessibilityNote'];

/** Field types exempt from MUST coverage (layout / non-input). */
const MUST_EXEMPT: ReadonlySet<FormEngineFieldType> = new Set([
  'message',
  'calculate',
  'hidden',
]);

/** The full set of required slot names for a tier, for a given field type. */
export function requiredSlots(type: FormEngineFieldType, tier: QaTier): string[] {
  if (tier === 'must') {
    if (MUST_EXEMPT.has(type)) return [];
    return [...(MUST_SLOTS_BY_TYPE[type] ?? []), ...CROSS_CUTTING_MUST];
  }
  if (tier === 'should') return [...SHOULD_SLOTS];
  return [...NICE_SLOTS];
}

/** A slot is "declared" when its key is present (concrete | "none" | "auto"). */
function declaredCount(declared: Record<string, QaSlotValue>, slots: string[]): number {
  return slots.filter((s) => Object.hasOwn(declared, s)).length;
}

/** Per-field QA completion percentages. */
export interface QaFieldCompletion {
  mustPct: number;
  shouldPct: number;
  nicePct: number;
  /** Slots not yet declared, grouped by tier. */
  missing: Array<{ tier: QaTier; slot: string }>;
}

/**
 * Deterministic per-field completion (FORM_QA_RULES "Completion algorithm").
 * No AI, no DB — pure compute over the field type + its `qa` block.
 */
export function computeFieldCompletion(
  type: FormEngineFieldType,
  qa: QaBlock,
): QaFieldCompletion {
  const tiers: QaTier[] = ['must', 'should', 'nice'];
  const pct: Record<QaTier, number> = { must: 100, should: 100, nice: 100 };
  const missing: QaFieldCompletion['missing'] = [];

  for (const tier of tiers) {
    const slots = requiredSlots(type, tier);
    if (slots.length === 0) {
      pct[tier] = 100;
      continue;
    }
    const declared = declaredCount(qa[tier], slots);
    pct[tier] = Math.round((declared / slots.length) * 100);
    for (const slot of slots) {
      if (!Object.hasOwn(qa[tier], slot)) {
        missing.push({ tier, slot });
      }
    }
  }

  return {
    mustPct: pct.must,
    shouldPct: pct.should,
    nicePct: pct.nice,
    missing,
  };
}

/**
 * Auto-sync mirror: when a field validator changes, mirror it into the QA
 * MUST block so the author affirms intent (FORM_QA_RULES "Risks" — mirroring
 * drift). Returns a new QA block; never mutates the input.
 */
export function syncQaMirror(field: LeafField, qa: QaBlock): QaBlock {
  const next: QaBlock = {
    must: { ...qa.must },
    should: { ...qa.should },
    nice: { ...qa.nice },
  };
  if (field.validators?.required !== undefined) {
    next.must.requiredDecided = field.validators.required;
  }
  if (field.maxSize !== undefined) {
    next.must.maxSizeMB = Math.round(field.maxSize / (1024 * 1024));
  }
  if (field.step !== undefined) next.must.step = field.step;
  return next;
}
