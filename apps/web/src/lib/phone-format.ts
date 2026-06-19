// Phone number formatting and validation using libphonenumber-js.
// Keeps formatting logic in one place so every caller normalises numbers
// the same way (E.164 storage, locale-aware display).
import {
  parsePhoneNumber,
  isValidPhoneNumber,
  type CountryCode,
} from 'libphonenumber-js';

/**
 * Default region used when no country code prefix is present and the caller
 * passes no `region`. Mirrors the `default_phone_region` system setting's
 * default (BO). The per-call `region` argument always prevails; a ctx-aware
 * server caller should pass `getRuntimeValue(ctx, 'default_phone_region')`.
 */
const DEFAULT_REGION: CountryCode = 'BO';

/** Returns `true` if the string is a plausibly valid phone number. */
export function isValidPhone(raw: string, region: CountryCode = DEFAULT_REGION): boolean {
  try {
    return isValidPhoneNumber(raw, region);
  } catch {
    return false;
  }
}

/** Normalise to E.164 ("+34612345678"). Returns `null` if unparseable. */
export function toE164(raw: string, region: CountryCode = DEFAULT_REGION): string | null {
  try {
    const parsed = parsePhoneNumber(raw, region);
    if (!parsed.isValid()) return null;
    return parsed.format('E.164');
  } catch {
    return null;
  }
}

/** Format for display in the UI (national format if same region, international otherwise). */
export function toDisplayPhone(raw: string, region: CountryCode = DEFAULT_REGION): string {
  try {
    const parsed = parsePhoneNumber(raw, region);
    if (!parsed.isValid()) return raw;
    return parsed.country === region
      ? parsed.formatNational()
      : parsed.formatInternational();
  } catch {
    return raw;
  }
}

/** Strip all non-digit/+ chars then try to parse. Used for import normalisation. */
export function normalisePhone(raw: string, region: CountryCode = DEFAULT_REGION): string {
  const e164 = toE164(raw, region);
  return e164 ?? raw.trim();
}
