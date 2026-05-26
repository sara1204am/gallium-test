// Form Engine — Editor i18n bridge helpers.
//
// `I18nLabelEditor` edits an `I18nMap` (`{ en: "Name", fr: "Nom" }`), but a
// `LeafField` carries its default-language label as a flat string (`label`) and
// other locales under `translations[locale].label`; a section sentinel carries
// just `text`. These pure helpers project a field's label across locales into an
// `I18nMap` for the editor, and fold an edited map back into the field shape.

import {
  isSectionSentinel,
  type FieldElement,
  type I18nMap,
  type LeafField,
  type SectionSentinel,
} from '@ga10/shared';

/** Build an `I18nMap` for a leaf field's label across the project languages. */
export function leafLabelMap(
  field: LeafField,
  languages: string[],
  defaultLang: string,
): I18nMap {
  const map: I18nMap = {};
  for (const lang of languages) {
    if (lang === defaultLang) {
      map[lang] = field.label ?? '';
    } else {
      map[lang] = field.translations?.[lang]?.label ?? '';
    }
  }
  return map;
}

/** Fold an edited label map back onto a leaf field. Returns a NEW field. */
export function applyLeafLabelMap(
  field: LeafField,
  map: I18nMap,
  defaultLang: string,
): LeafField {
  const next: LeafField = { ...field };
  next.label = map[defaultLang] ?? '';
  const translations = { ...(field.translations ?? {}) };
  for (const [lang, value] of Object.entries(map)) {
    if (lang === defaultLang) continue;
    const prev = translations[lang] ?? {};
    if (value) {
      translations[lang] = { ...prev, label: value };
    } else if (prev.label != null) {
      // Drop an emptied translation label, keeping any sibling fields.
      const { label: _drop, ...rest } = prev;
      translations[lang] = rest;
    }
  }
  next.translations = translations;
  return next;
}

/** Build an `I18nMap` for a constraint message across project languages. */
export function messageMap(
  field: LeafField,
  languages: string[],
): I18nMap {
  const stored = field.validators?.constraintMessage ?? {};
  const map: I18nMap = {};
  for (const lang of languages) map[lang] = stored[lang] ?? '';
  return map;
}

/** Fold an edited constraint-message map onto a leaf field's validators. */
export function applyMessageMap(field: LeafField, map: I18nMap): LeafField {
  const cleaned: I18nMap = {};
  for (const [lang, value] of Object.entries(map)) {
    if (value) cleaned[lang] = value;
  }
  return {
    ...field,
    validators: {
      ...field.validators,
      constraintMessage: Object.keys(cleaned).length ? cleaned : undefined,
    },
  };
}

/** Build an `I18nMap` for a section heading across project languages. */
export function sectionHeadingMap(
  section: SectionSentinel,
  languages: string[],
  defaultLang: string,
): I18nMap {
  const map: I18nMap = {};
  for (const lang of languages) {
    map[lang] = lang === defaultLang ? section.text ?? '' : '';
  }
  return map;
}

/**
 * Fold an edited heading map onto a section sentinel. The sentinel only carries
 * a single `text` field on the wire (the default-language heading); non-default
 * locales are resolved at publish time, so we persist the default here.
 */
export function applySectionHeadingMap(
  element: FieldElement,
  map: I18nMap,
  defaultLang: string,
): FieldElement {
  if (!isSectionSentinel(element)) return element;
  return { ...element, text: map[defaultLang] ?? '' };
}
