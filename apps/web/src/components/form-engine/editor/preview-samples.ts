// Form Engine — Live preview sample-value generator.
//
// Produces a `Record<string, unknown>` of plausible sample answers for the
// editor's Preview drawer, given the working schema. Mirrors the prototype's
// `generateSampleValues` (see `tmp/form_engine/src/ai.jsx`) but is typed and
// keyed by the renderer-side `FormField` shape (after `toRenderFields`) so it
// composes cleanly with `Ga10FormsRenderer`'s `initialValues` contract.
//
// Determinism: a single 32-bit `seed` plus the field `name` (hashed) seeds an
// inline Mulberry32 PRNG, so the same seed produces stable values per field —
// pressing "Regenerate" bumps the seed and rolls a fresh, reproducible set.
// No external dependency.
//
// Notes:
// - `section`, `message`, `calculate`, `hidden` fields contribute no value.
// - `select` / `radio` pick from `field.options` when provided (the adapter
//   inlines catalog options keyed by `field.catalog?.catalog` already).
// - `multiselect` picks a 1-3 element subset.
// - Numeric ranges fall back to [0, 100] when no min/max validators exist.

import type { FormField, FormFieldOption } from '@ga10/shared';

export type SampleValues = Record<string, unknown>;

/** Deterministic 32-bit PRNG (Mulberry32). */
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 0xffffffff;
  };
}

/** Cheap, stable string hash (djb2-ish) → 32-bit unsigned int. */
function hashString(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = (h * 33) ^ s.charCodeAt(i);
  }
  return h >>> 0;
}

/** Curated, non-PII sample banks. Mirrors the prototype's vocabularies. */
const SAMPLE_NAMES = [
  'Aisha Patel',
  'Marcus Chen',
  'Sofia Reyes',
  'Jordan Ellis',
  'Mei Lin',
  'Daniel Cohen',
  'Priya Joshi',
  'Liam Walker',
  'Hana Suzuki',
  'Omar Haddad',
];

const SAMPLE_PLACES = [
  'Phoenix',
  'Lisbon',
  'Toronto',
  'Madrid',
  'Berlin',
  'Mexico City',
  'Cape Town',
  'Singapore',
];

const SAMPLE_WORDS = [
  'Excellent service overall.',
  'Address change pending review.',
  'Renewal scheduled next quarter.',
  'Replacement after recent loss.',
  'Awaiting confirmation from the office.',
  'Looking forward to onboarding.',
];

const SAMPLE_EMAILS_LOCAL = [
  'aisha.patel',
  'marcus.chen',
  'sofia.r',
  'jordan',
  'mei.lin',
];

interface NumberValidatorArgs {
  min?: number;
  max?: number;
  gte?: number;
  lte?: number;
}

function extractNumberBounds(field: FormField): { min: number; max: number } {
  let min = 0;
  let max = 100;
  for (const v of field.validators ?? []) {
    const args = (v.args ?? {}) as NumberValidatorArgs;
    if (v.kind === 'min' || v.kind === 'gte') {
      if (typeof args.min === 'number') min = args.min;
      else if (typeof args.gte === 'number') min = args.gte;
    } else if (v.kind === 'max' || v.kind === 'lte') {
      if (typeof args.max === 'number') max = args.max;
      else if (typeof args.lte === 'number') max = args.lte;
    }
  }
  if (max < min) max = min + 100;
  return { min, max };
}

function pickFrom<T>(rand: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rand() * arr.length) % arr.length] as T;
}

function pickByKeyword(
  name: string,
  rand: () => number,
): string | null {
  const k = name.toLowerCase();
  if (
    k.includes('first') && k.includes('name')
  ) {
    return pickFrom(rand, SAMPLE_NAMES).split(' ')[0] ?? 'Alex';
  }
  if (k.includes('last') && k.includes('name')) {
    return pickFrom(rand, SAMPLE_NAMES).split(' ')[1] ?? 'Doe';
  }
  if (k.includes('name')) return pickFrom(rand, SAMPLE_NAMES);
  if (k.includes('city') || k.includes('place') || k.includes('town')) {
    return pickFrom(rand, SAMPLE_PLACES);
  }
  if (k.includes('email')) {
    return `${pickFrom(rand, SAMPLE_EMAILS_LOCAL)}@example.com`;
  }
  if (k.includes('phone') || k.includes('tel') || k.includes('mobile')) {
    const last = String(Math.floor(rand() * 9000) + 1000);
    return `+1 555 0${last.slice(0, 3)}`;
  }
  if (k.includes('address')) {
    const num = Math.floor(rand() * 8999) + 100;
    return `${num} ${pickFrom(rand, SAMPLE_PLACES)} Ave`;
  }
  return null;
}

function recentDateISO(rand: () => number, withTime = false): string {
  // Within the last 18 months.
  const now = Date.now();
  const span = 1000 * 60 * 60 * 24 * 30 * 18;
  const ts = now - Math.floor(rand() * span);
  const d = new Date(ts);
  if (withTime) return d.toISOString();
  return d.toISOString().slice(0, 10);
}

function generateOne(field: FormField, rand: () => number): unknown {
  const opts: FormFieldOption[] | undefined = field.options;
  switch (field.type) {
    case 'text': {
      const kw = pickByKeyword(field.name, rand);
      if (kw !== null) return kw;
      return pickFrom(rand, SAMPLE_WORDS);
    }
    case 'textarea':
    case 'rich-text': {
      return `${pickFrom(rand, SAMPLE_WORDS)} ${pickFrom(rand, SAMPLE_WORDS)}`;
    }
    case 'number':
    case 'rating': {
      if (field.type === 'rating') return Math.floor(rand() * 5) + 1;
      const { min, max } = extractNumberBounds(field);
      return Math.floor(rand() * (max - min + 1)) + min;
    }
    case 'email': {
      return `${pickFrom(rand, SAMPLE_EMAILS_LOCAL)}@example.com`;
    }
    case 'phone': {
      const last = String(Math.floor(rand() * 9000) + 1000);
      return `+1 555 0${last.slice(0, 3)}`;
    }
    case 'date': {
      return recentDateISO(rand, false);
    }
    case 'datetime': {
      return recentDateISO(rand, true);
    }
    case 'time': {
      const hh = String(Math.floor(rand() * 24)).padStart(2, '0');
      const mm = String(Math.floor(rand() * 60)).padStart(2, '0');
      return `${hh}:${mm}`;
    }
    case 'masked-text': {
      // A plausible formatted value (the field's own mask still applies on input).
      const kw = pickByKeyword(field.name, rand);
      if (kw !== null) return kw;
      const block = () => String(Math.floor(rand() * 9000) + 1000);
      return `${block()} ${block()} ${block()}`;
    }
    case 'slider': {
      const { min, max } = extractNumberBounds(field);
      return Math.floor(rand() * (max - min + 1)) + min;
    }
    case 'autocomplete':
    case 'select-input': {
      if (opts && opts.length > 0) return pickFrom(rand, opts).value;
      const kw = pickByKeyword(field.name, rand);
      return kw ?? pickFrom(rand, SAMPLE_WORDS);
    }
    case 'multiple-upload': {
      return [];
    }
    case 'map': {
      return null;
    }
    case 'select':
    case 'radio': {
      if (opts && opts.length > 0) return pickFrom(rand, opts).value;
      return '';
    }
    case 'multiselect':
    case 'checkbox': {
      // checkbox in the runtime is a single boolean; multi-checkbox would be
      // 'multiselect'. Handle each accordingly.
      if (field.type === 'checkbox') return rand() > 0.5;
      if (opts && opts.length > 0) {
        const n = Math.max(1, Math.min(3, Math.floor(rand() * 3) + 1));
        const shuffled = [...opts].sort(() => rand() - 0.5);
        return shuffled.slice(0, n).map((o) => o.value);
      }
      return [];
    }
    case 'switch':
    case 'consent': {
      return rand() > 0.5;
    }
    case 'address': {
      const num = Math.floor(rand() * 8999) + 100;
      return `${num} ${pickFrom(rand, SAMPLE_PLACES)} Ave, ${pickFrom(rand, SAMPLE_PLACES)}`;
    }
    case 'signature':
    case 'file':
    case 'image': {
      // Renderer expects null/empty for unset file fields; leave the upload
      // dropzone in its empty state.
      return null;
    }
    case 'matrix':
    case 'group': {
      return field.type === 'group' ? [] : {};
    }
    case 'ai-suggest':
      return pickFrom(rand, SAMPLE_WORDS);
    case 'section':
    case 'message':
    case 'calculate':
    case 'hidden':
      return undefined;
    default:
      return '';
  }
}

/**
 * Build a `Record<string, unknown>` of deterministic sample values for the
 * given schema. Fields with no meaningful sample value (section / message /
 * calculate / hidden) are simply omitted so they don't shadow the renderer's
 * own defaults (e.g. message bodies).
 */
export function generateSampleValues(
  schema: ReadonlyArray<FormField>,
  seed: number,
): SampleValues {
  const out: SampleValues = {};
  for (const field of schema) {
    if (
      field.type === 'section' ||
      field.type === 'message' ||
      field.type === 'calculate' ||
      field.type === 'hidden'
    ) {
      continue;
    }
    // Per-field seed so reorderings don't shift unrelated fields' values.
    const rand = mulberry32((seed + hashString(field.name)) >>> 0);
    const v = generateOne(field, rand);
    if (v !== undefined) out[field.name] = v;
  }
  return out;
}
