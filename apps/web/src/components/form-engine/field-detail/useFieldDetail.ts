'use client';

// Form Engine — field-detail form hook.
//
// FE-5 (field-detail panel). Drives the per-field editor with React Hook
// Form + Zod (`@hookform/resolvers`). The RHF form edits a flat draft shape
// derived from `LeafField`; on every valid change it emits the rebuilt
// `LeafField` back to the editor canvas.

import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  formEngineFieldTypeSchema,
  i18nMapSchema,
  type FieldValidators,
  type I18nMap,
  type LeafField,
} from '@ga10/shared';

/**
 * The flat RHF draft for one leaf field. i18n maps (`label`, `constraintMessage`)
 * are edited via a side channel because RHF does not register dynamic record
 * keys cleanly; everything else is a registered field.
 */
export interface FieldDetailDraft {
  type: z.infer<typeof formEngineFieldTypeSchema>;
  key: string;
  label: I18nMap;
  required: boolean;
  constraint: string;
  constraintMessage: I18nMap;
  relevant: string;
  calculation: string;
  /** Default value as a raw string (coerced to the field type on rebuild). */
  defaultValue: string;
  hidden: boolean;
  catalogCode: string;
  /**
   * `TableColumnDef.id` this field writes to. Empty string when unbound — the
   * draft uses a string so RHF can register it; the rebuild promotes blank to
   * `undefined` on the wire shape.
   */
  linkedColumnKey: string;
  /** REQ-17: omit this field from PDF export / print view. */
  pdfHidden: boolean;
}

/** Zod schema for the draft — client + RHF resolver share it. */
export const fieldDetailDraftSchema = z.object({
  type: formEngineFieldTypeSchema,
  key: z
    .string()
    .min(1, 'keyRequired')
    .regex(/^[a-z][a-z0-9_]*$/, 'keyConvention'),
  label: i18nMapSchema,
  required: z.boolean(),
  constraint: z.string(),
  constraintMessage: i18nMapSchema,
  relevant: z.string(),
  calculation: z.string(),
  defaultValue: z.string(),
  hidden: z.boolean(),
  catalogCode: z.string(),
  linkedColumnKey: z.string(),
  pdfHidden: z.boolean(),
});

/** Convert a stored `LeafField` into the flat RHF draft. */
export function leafToDraft(field: LeafField): FieldDetailDraft {
  return {
    type: field.type,
    key: field.key,
    // FE-0's `label` is a single i18n KEY string. The editor authors the
    // literal per-language text and stores it under a `_key` entry.
    // FOLLOW-UP: full per-language label authoring writes into the package
    // i18n tree at publish time; the draft keeps an `I18nMap` keyed by `_key`.
    label: { _key: field.label ?? '' },
    required: field.validators?.required ?? false,
    constraint: field.validators?.constraint ?? '',
    constraintMessage: field.validators?.constraintMessage ?? {},
    relevant: field.validators?.relevant ?? '',
    calculation: field.calculation ?? '',
    defaultValue:
      field.default === undefined || field.default === null
        ? ''
        : String(field.default),
    hidden: field.hidden ?? false,
    catalogCode: field.catalogCode ?? '',
    linkedColumnKey: field.linkedColumnKey ?? '',
    pdfHidden: field.pdf?.hidden ?? false,
  };
}

/** Rebuild a `LeafField` from the draft, dropping empty optional slots. */
export function draftToLeaf(draft: FieldDetailDraft, uid: string | undefined): LeafField {
  const validators: FieldValidators = {};
  if (draft.required) validators.required = true;
  if (draft.constraint.trim()) validators.constraint = draft.constraint.trim();
  if (Object.keys(draft.constraintMessage).length > 0) {
    validators.constraintMessage = draft.constraintMessage;
  }
  if (draft.relevant.trim()) validators.relevant = draft.relevant.trim();

  const leaf: LeafField = {
    type: draft.type,
    key: draft.key,
    label: draft.label._key ?? '',
  };
  if (uid) leaf.uid = uid;
  if (Object.keys(validators).length > 0) leaf.validators = validators;
  if (draft.type === 'calculate' || draft.calculation.trim()) {
    leaf.calculation = draft.calculation.trim();
  }
  if (draft.defaultValue.trim()) leaf.default = draft.defaultValue.trim();
  if (draft.hidden) leaf.hidden = true;
  if (draft.catalogCode.trim()) leaf.catalogCode = draft.catalogCode.trim();
  if (draft.linkedColumnKey.trim()) {
    leaf.linkedColumnKey = draft.linkedColumnKey.trim();
  }
  if (draft.pdfHidden) leaf.pdf = { hidden: true };
  return leaf;
}

/** RHF form instance for the field-detail panel. */
export function useFieldDetail(field: LeafField) {
  const form = useForm<FieldDetailDraft>({
    resolver: zodResolver(fieldDetailDraftSchema),
    defaultValues: leafToDraft(field),
    mode: 'onChange',
  });

  // Re-seed the form whenever the selected field changes (by uid/key).
  useEffect(() => {
    form.reset(leafToDraft(field));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field.uid, field.key]);

  return form;
}
