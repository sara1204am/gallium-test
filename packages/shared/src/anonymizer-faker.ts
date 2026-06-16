// Pure helpers for the faker-based anonymizer preset system.
// Kept side-effect-free; consumers (web preview service + worker job) supply
// their own @faker-js/faker instance and pass it in.

import { FAKER_RULE_REGEX } from './types/anonymizer';

/** Minimal faker shape required by resolveFakerValue. The full @faker-js/faker
 *  satisfies this structurally; we only need indexed access. */
export interface FakerLike {
  readonly [segment: string]: unknown;
}

/** Safely walk a faker dot-path (validated against FAKER_RULE_REGEX by the
 *  caller) and invoke the resulting function with no args. Returns undefined
 *  if the path is invalid or the leaf isn't callable. The caller is
 *  responsible for serialising the result per the target AnonymizerDataType. */
export function resolveFakerValue(rule: string, faker: FakerLike): unknown {
  if (!FAKER_RULE_REGEX.test(rule)) return undefined;
  const segments = rule.split('.');
  let cursor: unknown = faker;
  for (const seg of segments) {
    if (cursor == null || typeof cursor !== 'object') return undefined;
    // Read-only descent. `FAKER_RULE_REGEX` already forbids underscores so
    // `__proto__`/`constructor`/`prototype` cannot appear, but guard explicitly
    // for defence-in-depth — this only ever reads, never assigns.
    if (seg === '__proto__' || seg === 'constructor' || seg === 'prototype') return undefined;
    // nosemgrep: javascript.lang.security.audit.prototype-pollution.prototype-pollution-loop.prototype-pollution-loop
    cursor = (cursor as Record<string, unknown>)[seg];
  }
  if (typeof cursor !== 'function') return undefined;
  try {
    return (cursor as () => unknown)();
  } catch {
    return undefined;
  }
}

/** Coerce a value produced by faker to a JS primitive suitable for a Prisma
 *  update payload. `date` → Date, `number` → Number, else → String. */
export function coerceFakerValue(
  raw: unknown,
  target: 'string' | 'number' | 'boolean' | 'date' | 'email' | 'uuid',
): string | number | boolean | Date | null {
  if (raw == null) return null;
  if (target === 'date') {
    if (raw instanceof Date) return raw;
    if (typeof raw === 'string' || typeof raw === 'number') {
      const d = new Date(raw);
      if (!Number.isNaN(d.getTime())) return d;
    }
    return null;
  }
  if (target === 'number') {
    const n = typeof raw === 'number' ? raw : Number(raw);
    return Number.isFinite(n) ? n : 0;
  }
  if (target === 'boolean') {
    return Boolean(raw);
  }
  // string | email | uuid
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
  return String(raw ?? '');
}
