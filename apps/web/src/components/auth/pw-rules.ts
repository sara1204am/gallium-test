import { PASSWORD_MIN_LENGTH, PASSWORD_REGEX_NUMBER, PASSWORD_REGEX_SYMBOL } from '@ga10/shared';

/**
 * Password strength rules driving the live checklist + 3-segment meter.
 * These MUST mirror the shared zod `passwordSchema` (@ga10/shared) so the
 * checklist and the resolver never disagree — they reuse the very same
 * constants/regexes the schema is built from.
 */
export interface PwRule {
  id: 'len' | 'num' | 'sym';
  /** i18n key suffix under accessPages.passwordRules.* */
  key: string;
  test: (v: string) => boolean;
}

export const PW_RULES: PwRule[] = [
  { id: 'len', key: 'length', test: (v) => v.length >= PASSWORD_MIN_LENGTH },
  { id: 'num', key: 'number', test: (v) => PASSWORD_REGEX_NUMBER.test(v) },
  { id: 'sym', key: 'symbol', test: (v) => PASSWORD_REGEX_SYMBOL.test(v) },
];

export function pwScore(v: string): number {
  return PW_RULES.reduce((n, r) => n + (r.test(v) ? 1 : 0), 0);
}
