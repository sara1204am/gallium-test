// REQ-3: form-level i18n helpers.
//
// The resolver returns a per-locale slice of every translation row that
// belongs to a form. Two scopes exist:
//
//   - **Form-level** (REQ-3): chrome strings — form title, section headers,
//     submit button labels, validation defaults. Module = `form-engine.<slug>`.
//   - **Field-level** (REQ-33): label / placeholder / helpText per field, lives
//     inside `LeafField.translations` rather than the `translation` table.
//
// Both are passed to the renderer in the same `i18n` payload key but the
// resolver builds them from different sources.

import type { PrismaClient } from '@prisma/client';
import type { LeafField, FieldTranslations } from '@ga10/shared';

export type LocaleBundle = Record<string, string>;
export type FormI18nPayload = Record<string, LocaleBundle>;

const FORM_MODULE_PREFIX = 'form-engine.';

function moduleForForm(slug: string): string {
  return `${FORM_MODULE_PREFIX}${slug}`;
}

/**
 * Load every form-level translation row (chrome strings) for a given form
 * slug, indexed by locale.
 */
export async function loadFormI18n(
  prisma: PrismaClient,
  slug: string,
): Promise<FormI18nPayload> {
  const rows = await prisma.translation.findMany({
    where: { module: moduleForForm(slug) },
    select: { lang: true, key: true, value: true },
  });
  const out: FormI18nPayload = {};
  for (const row of rows) {
    const bucket = (out[row.lang] ??= {});
    bucket[row.key] = row.value;
  }
  return out;
}

/**
 * Merge field-level translations (REQ-33) — stored inline on each `LeafField`
 * — into the form-level bundle so the renderer can look up everything from a
 * single `i18n` payload.
 *
 * Fields with no `translations` map are skipped silently. Existing form-level
 * keys are NOT overwritten; field translations are namespaced as
 * `field.<key>.{label,placeholder,helpText}` so collisions are rare by design.
 */
export function mergeFieldTranslations(
  base: FormI18nPayload,
  fields: LeafField[],
): FormI18nPayload {
  const out: FormI18nPayload = { ...base };
  for (const field of fields) {
    const tr = field.translations as FieldTranslations | undefined;
    if (!tr) continue;
    for (const [locale, strings] of Object.entries(tr)) {
      const bucket = (out[locale] ??= { ...(base[locale] ?? {}) });
      const ns = `field.${field.key}`;
      if (strings.label != null) bucket[`${ns}.label`] = strings.label;
      if (strings.placeholder != null) bucket[`${ns}.placeholder`] = strings.placeholder;
      if (strings.helpText != null) bucket[`${ns}.helpText`] = strings.helpText;
      if (strings.validationMessages) {
        for (const [vKey, vMsg] of Object.entries(strings.validationMessages)) {
          bucket[`${ns}.validation.${vKey}`] = vMsg;
        }
      }
    }
  }
  return out;
}

/**
 * Pick a single locale's bundle, falling back to the next-intl default chain.
 * Useful when the renderer wants a single-locale slice rather than the whole
 * `Record<locale, …>`. Falls back: requested → primary → first available.
 */
export function pickLocale(
  payload: FormI18nPayload,
  locale: string,
  fallbackChain: string[] = ['en'],
): LocaleBundle {
  if (payload[locale]) return payload[locale];
  for (const f of fallbackChain) {
    if (payload[f]) return payload[f];
  }
  const first = Object.values(payload)[0];
  return first ?? {};
}
