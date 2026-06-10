/**
 * Language code → flag rendering helpers.
 *
 * We delegate the actual rendering to `flag-icons` (CSS-only SVGs via the
 * `.fi` / `.fi-xx` classes — see apps/web/src/app/layout.tsx for the global
 * import). This avoids relying on the host OS's emoji font, which is the
 * root cause of "I see `GB` instead of a flag" on systems without regional
 * indicator support.
 *
 * Two-letter language codes are ambiguous (e.g. `en` is the English language,
 * not the country Eritrea), so we map every supported language to the right
 * ISO 3166-1 alpha-2 country explicitly. The flag-icons classes use the
 * country code (`fi-gb` for the UK, `fi-sa` for Saudi Arabia, …), not the
 * language code.
 *
 * Pure / no React — safe to import from client or server.
 */

/**
 * Map a BCP-47 language code (or language-region) to a flag-icons country
 * class suffix. Returns `null` when no country mapping is known.
 */
const LANGUAGE_TO_COUNTRY: Record<string, string> = {
  en: 'gb',
  es: 'es',
  fr: 'fr',
  pt: 'pt',
  de: 'de',
  it: 'it',
  ar: 'sa',
  zh: 'cn',
  ja: 'jp',
  ko: 'kr',
  ru: 'ru',
  nl: 'nl',
  sv: 'se',
  pl: 'pl',
  tr: 'tr',
  el: 'gr',
  he: 'il',
  fa: 'ir',
  ur: 'pk',
  hi: 'in',
  bn: 'bd',
  th: 'th',
  vi: 'vn',
  id: 'id',
  ms: 'my',
  tl: 'ph',
  ro: 'ro',
  cs: 'cz',
  hu: 'hu',
  fi: 'fi',
  da: 'dk',
  no: 'no',
  uk: 'ua',
  ca: 'es',
  gl: 'es',
  eu: 'es',
  sw: 'ke',
  af: 'za',
  am: 'et',
  km: 'kh',
  my: 'mm',
  ne: 'np',
  si: 'lk',
  ps: 'af',
  ku: 'iq',
  yi: 'il',
};

/** Resolve a BCP-47 code to a flag-icons country suffix. */
export function flagCountryForLang(code: string): string | null {
  if (!code) return null;
  const lower = code.toLowerCase();
  const [lang, region] = lower.split('-');
  if (!lang) return null;
  if (region && /^[a-z]{2}$/.test(region)) return region;
  return LANGUAGE_TO_COUNTRY[lang] ?? null;
}

/**
 * The flag-icons CSS class for a language code, e.g. `fi fi-gb` for `en`.
 * Returns `fi fi-xx` (a transparent neutral square) when no mapping exists
 * so the visual slot stays reserved without a misleading flag.
 */
export function flagClassForLang(code: string): string {
  const country = flagCountryForLang(code);
  return country ? `fi fi-${country}` : 'fi fi-xx';
}

/**
 * Returns an array of `fi fi-xx` classes, one per language. Use in JSX
 * instead of an emoji to render an actual SVG flag.
 */
export function flagClassesForLangs(codes: readonly string[]): string[] {
  return codes.map(flagClassForLang);
}

