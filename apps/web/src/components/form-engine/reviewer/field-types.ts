// Form Engine — Reviewer friendly field types (spec §9).
//
// The Reviewer screen presents a REDUCED, friendly type vocabulary — distinct
// from the editor's full 14-type catalogue (spec §6.6). A reviewer is correcting
// AI extraction, not authoring expressions, so they choose from plain-language
// buckets. This module is the single source of truth for the bidirectional map
// between those friendly buckets and the underlying `FormEngineFieldType` (+ the
// sub-properties that disambiguate buckets sharing one base type).
//
// Notable mappings (two friendly buckets share one base type each):
//   • Number (whole)   ↔ number    + maxFractionDigits: 0
//   • Number (decimal) ↔ number    (no/positive maxFractionDigits)
//   • Date             ↔ datetime  + showTime: false
//   • Date and time    ↔ datetime  + showTime: true
//   • Single choice    ↔ select / radio
//   • Multiple choice  ↔ multiselect / checkbox
//   • Map location     — no native engine type; carried as `text` (closest
//     round-trippable carrier; reviewers rarely re-classify these). When a base
//     type has no friendly bucket (rating/editor/calculate/hidden), we surface
//     the nearest bucket so the dropdown is never blank; changing it rewrites the
//     base type, which is the reviewer's intent.
//
// Pure module — no React, no i18n (labels come from `formEngine.reviewer.types.*`
// via a key). CLIENT-SAFE: depends only on `@ga10/shared` types.

import type { FormEngineFieldType, LeafField } from '@ga10/shared';

/** The reduced friendly buckets a reviewer chooses from, in display order. */
export type FriendlyFieldType =
  | 'text'
  | 'numberWhole'
  | 'numberDecimal'
  | 'date'
  | 'datetime'
  | 'singleChoice'
  | 'multipleChoice'
  | 'note'
  | 'photo'
  | 'mapLocation';

/** Ordered list backing the dropdown options. */
export const FRIENDLY_FIELD_TYPES: FriendlyFieldType[] = [
  'text',
  'numberWhole',
  'numberDecimal',
  'date',
  'datetime',
  'singleChoice',
  'multipleChoice',
  'note',
  'photo',
  'mapLocation',
];

/** i18n key (under `formEngine.reviewer.types`) for a friendly bucket's label. */
export function friendlyTypeKey(friendly: FriendlyFieldType): string {
  return friendly;
}

/**
 * Classify a leaf field into its friendly bucket. Discriminates the buckets that
 * share a base type via `maxFractionDigits` (number) and `showTime` (datetime).
 * Types without a dedicated bucket fall back to their nearest friendly match so
 * the dropdown always shows a value.
 */
export function toFriendlyType(field: LeafField): FriendlyFieldType {
  switch (field.type) {
    case 'number':
      return field.maxFractionDigits === 0 ? 'numberWhole' : 'numberDecimal';
    case 'datetime':
      return field.showTime ? 'datetime' : 'date';
    case 'select':
    case 'radio':
      return 'singleChoice';
    case 'multiselect':
    case 'checkbox':
      return 'multipleChoice';
    case 'message':
    case 'editor':
      return 'note';
    case 'upload':
      return 'photo';
    // No friendly bucket of their own — surface the closest plain label.
    case 'rating':
      return 'numberWhole';
    case 'calculate':
      return 'numberDecimal';
    case 'hidden':
    case 'text':
    case 'textarea':
    default:
      return 'text';
  }
}

/**
 * Apply a chosen friendly bucket back onto a leaf field, rewriting `type` and the
 * disambiguating sub-properties. Returns a NEW field (never mutates). Choice and
 * catalog bindings are preserved where the base type still supports them; switching
 * away from a choice type clears inline options/catalog so the field stays valid.
 */
export function applyFriendlyType(
  field: LeafField,
  friendly: FriendlyFieldType,
): LeafField {
  // Start from the field minus the sub-properties this function owns, so a switch
  // never leaves a stale `showTime` / `maxFractionDigits` behind.
  const {
    showTime: _showTime,
    maxFractionDigits: _maxFractionDigits,
    ...rest
  } = field;
  const base: LeafField = { ...rest };

  const clearChoice = (f: LeafField): LeafField => {
    const { catalogCode: _c, options: _o, ...withoutChoice } = f;
    return withoutChoice;
  };

  switch (friendly) {
    case 'text':
      return { ...clearChoice(base), type: 'text' };
    case 'numberWhole':
      return { ...clearChoice(base), type: 'number', maxFractionDigits: 0 };
    case 'numberDecimal':
      return { ...clearChoice(base), type: 'number' };
    case 'date':
      return { ...clearChoice(base), type: 'datetime', showTime: false };
    case 'datetime':
      return { ...clearChoice(base), type: 'datetime', showTime: true };
    case 'singleChoice':
      return { ...base, type: 'select' };
    case 'multipleChoice':
      return { ...base, type: 'multiselect' };
    case 'note':
      return { ...clearChoice(base), type: 'message' };
    case 'photo':
      return { ...clearChoice(base), type: 'upload' };
    case 'mapLocation':
      // No native map type — carry as text (round-trippable).
      return { ...clearChoice(base), type: 'text' };
    default:
      return base;
  }
}

/**
 * The AI-detected type to surface in the "Detected as: …" note. Prefers a
 * per-field detected hint emitted by the analyze job (carried as an extra key on
 * the raw field), falling back to the field's current base `type`.
 */
export function detectedTypeOf(field: LeafField): FormEngineFieldType | string {
  const hint = (field as { detectedType?: unknown }).detectedType;
  if (typeof hint === 'string' && hint.length > 0) return hint;
  return field.type;
}
