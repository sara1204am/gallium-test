// Build a Zod schema for a form-response payload from its FormField[]
// definition. Covers the Tier 1 field types with type-specific validation
// (email, phone, date formats, signature data-URL, file presence) and applies
// the field-level `validators` array (min/max/minLength/maxLength/pattern).
//
// The same schema is used on both sides: the React renderer via
// `@hookform/resolvers/zod` and the server submit path in `form.service.ts`.
// This guarantees client/server parity — a value the form accepts will pass the
// service, and vice versa.
import { z, type ZodTypeAny } from 'zod';
import type { FormField } from './forms';
import type { FormNode, RepeatableNode } from '../forms/nodes';
import { childNodeGroups, isRepeatableNode, isStructuralNode } from '../forms/nodes';

type ValidatorSpec = { kind: string; args?: Record<string, unknown> };

/** Upper bound on a form-author-supplied `pattern` validator. Caps the attack
 *  surface for catastrophic-backtracking patterns; real format patterns are far
 *  shorter than this. */
const MAX_PATTERN_LENGTH = 1000;
const ALLOWED_REGEX_FLAGS = /^[gimsuy]*$/;

/**
 * Compile a form-author-supplied `pattern` validator into a RegExp. The pattern
 * originates from privileged form-authoring (not end-user submission), but we
 * still defend against bad input: cap the length, validate the flags, and never
 * throw on a malformed pattern (returns `null` so the field simply skips the
 * pattern constraint instead of crashing schema construction).
 */
function compilePatternValidator(value: string, rawFlags: unknown): RegExp | null {
  if (value.length === 0 || value.length > MAX_PATTERN_LENGTH) return null;
  const flags = typeof rawFlags === 'string' && ALLOWED_REGEX_FLAGS.test(rawFlags) ? rawFlags : undefined;
  try {
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
    // The pattern is authored by a privileged form designer, length-bounded
    // above, and compiled defensively (flags validated, errors swallowed). It is
    // never derived from untrusted end-user input.
    return new RegExp(value, flags); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  } catch {
    return null;
  }
}

function applyStringValidators(schema: z.ZodString, validators: ValidatorSpec[]): z.ZodString {
  let s = schema;
  for (const v of validators) {
    const args = v.args ?? {};
    switch (v.kind) {
      case 'minLength':
        if (typeof args.value === 'number') s = s.min(args.value, `must be at least ${args.value} characters`);
        break;
      case 'maxLength':
        if (typeof args.value === 'number') s = s.max(args.value, `must be at most ${args.value} characters`);
        break;
      case 'pattern':
        if (typeof args.value === 'string') {
          const compiled = compilePatternValidator(args.value, args.flags);
          if (compiled) {
            s = s.regex(compiled, typeof args.message === 'string' ? args.message : 'invalid format');
          }
        }
        break;
      case 'url':
        s = s.url('must be a valid URL') as unknown as z.ZodString;
        break;
    }
  }
  return s;
}

function applyNumberValidators(schema: z.ZodNumber, validators: ValidatorSpec[]): z.ZodNumber {
  let s = schema;
  for (const v of validators) {
    const args = v.args ?? {};
    switch (v.kind) {
      case 'min':
        if (typeof args.value === 'number') s = s.min(args.value, `must be ≥ ${args.value}`);
        break;
      case 'max':
        if (typeof args.value === 'number') s = s.max(args.value, `must be ≤ ${args.value}`);
        break;
      case 'integer':
        s = s.int('must be an integer');
        break;
    }
  }
  return s;
}

/** For optional string-like fields, treat `''` as `undefined` so the response
 * JSON stores `null` / nothing instead of an empty string. */
function optionalString(inner: ZodTypeAny): ZodTypeAny {
  return z.preprocess((v) => (v === '' ? undefined : v), inner.optional());
}

export function fieldSchema(field: FormField): ZodTypeAny {
  const validators: ValidatorSpec[] = Array.isArray(field.validators) ? field.validators : [];

  switch (field.type) {
    case 'text':
    case 'textarea': {
      let s = z.string();
      if (field.required) s = s.min(1, 'required');
      s = applyStringValidators(s, validators);
      return field.required ? s : optionalString(s);
    }

    case 'number': {
      let s = z.coerce.number().finite('must be a finite number');
      s = applyNumberValidators(s, validators);
      return field.required ? s : z.preprocess((v) => (v === '' ? undefined : v), s.optional());
    }

    case 'email': {
      let s = z.string().email('must be a valid email');
      s = applyStringValidators(s, validators);
      return field.required ? s : optionalString(s);
    }

    case 'password': {
      // String + the field's `validators` (e.g. minLength 12 + pattern for the
      // password policy). Optional fields treat '' as undefined (blank = keep).
      let s = z.string();
      if (field.required) s = s.min(1, 'required');
      s = applyStringValidators(s, validators);
      return field.required ? s : optionalString(s);
    }

    case 'phone': {
      let s = z.string().regex(/^\+?[\d\s\-(). ]{6,20}$/, 'must be a valid phone number');
      s = applyStringValidators(s, validators);
      return field.required ? s : optionalString(s);
    }

    case 'date': {
      const s = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');
      return field.required ? s : optionalString(s);
    }

    case 'datetime': {
      const s = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, 'expected datetime-local format');
      return field.required ? s : optionalString(s);
    }

    case 'select':
    case 'radio': {
      const values = (field.options ?? []).map((o) => o.value);
      const base: ZodTypeAny =
        values.length > 0 ? z.enum(values as [string, ...string[]]) : z.string().min(1, 'required');
      return field.required ? base : optionalString(base);
    }

    case 'multiselect': {
      const values = (field.options ?? []).map((o) => o.value);
      const item: ZodTypeAny = values.length > 0 ? z.enum(values as [string, ...string[]]) : z.string();
      let s: z.ZodArray<ZodTypeAny> = z.array(item);
      if (field.required) s = s.min(1, 'select at least one option');
      for (const v of validators) {
        const args = v.args ?? {};
        if (v.kind === 'minItems' && typeof args.value === 'number') s = s.min(args.value, `select at least ${args.value}`);
        if (v.kind === 'maxItems' && typeof args.value === 'number') s = s.max(args.value, `select at most ${args.value}`);
      }
      return field.required ? s : s.optional();
    }

    case 'checkbox': {
      // When required (e.g. terms of service), must be true.
      if (field.required) return z.literal(true, { errorMap: () => ({ message: 'must be accepted' }) });
      return z.boolean().optional().default(false);
    }

    case 'switch': {
      return z.boolean().optional().default(false);
    }

    case 'consent': {
      // A consent toggle (e.g. "I agree"). When required it must be accepted.
      if (field.required) return z.literal(true, { errorMap: () => ({ message: 'must be accepted' }) });
      return z.boolean().optional().default(false);
    }

    case 'rating': {
      // Numeric rating. Required ⇒ a positive number must be chosen; the field's
      // min/max validators still apply.
      let s = z.coerce.number().finite('must be a finite number');
      if (field.required) s = s.min(1, 'required');
      s = applyNumberValidators(s, validators);
      return field.required ? s : z.preprocess((v) => (v === '' || v == null ? undefined : v), s.optional());
    }

    case 'signature': {
      // Stored as data-URL string.
      const s = z.string().regex(/^data:image\/(png|jpeg|svg\+xml);base64,/, 'invalid signature data');
      return field.required ? s : optionalString(s);
    }

    case 'file':
    case 'image': {
      // Accept a File-like object (browser) or a non-empty string URL/key
      // (after upload). Using z.custom keeps this portable between Node and
      // browser without depending on the global `File` constructor.
      const fileLike = z.custom<File | string>(
        (v) => {
          if (typeof v === 'string') return v.length > 0;
          if (typeof v === 'object' && v !== null) {
            // A browser File, or a DMS-uploaded reference { dmsId | url | key }.
            if ('size' in v && 'name' in v) return true;
            if ('dmsId' in v || 'url' in v || 'key' in v) return true;
          }
          return false;
        },
        { message: 'file required' },
      );
      return field.required ? fileLike : fileLike.optional().nullable();
    }

    case 'multiple-upload': {
      // Array of File-like objects or uploaded `{ dmsId | url | key }` refs.
      const fileLike = z.custom<File | string>(
        (v) => {
          if (typeof v === 'string') return v.length > 0;
          if (typeof v === 'object' && v !== null) {
            if ('size' in v && 'name' in v) return true;
            if ('dmsId' in v || 'url' in v || 'key' in v) return true;
          }
          return false;
        },
        { message: 'file required' },
      );
      const arr = z.array(fileLike);
      return field.required ? arr.min(1, 'at least one file required') : arr.optional().nullable();
    }

    case 'time': {
      // Stored as a `HH:mm` (24h) string.
      const s = z.string().regex(/^\d{2}:\d{2}$/, 'expected HH:mm');
      return field.required ? s : optionalString(s);
    }

    case 'slider': {
      // A single number, or a `[min, max]` pair for a range slider.
      const single = z.coerce.number().finite('must be a finite number');
      const ranged = z.array(z.coerce.number().finite()).length(2);
      const s: ZodTypeAny = z.union([single, ranged]);
      return field.required ? s : z.preprocess((v) => (v === '' || v == null ? undefined : v), s.optional());
    }

    case 'autocomplete': {
      // Free text or a chosen option value.
      let s = z.string();
      s = applyStringValidators(s, validators);
      return field.required ? s.min(1, 'required') : optionalString(s);
    }

    case 'masked-text': {
      // Masked string input (e.g. phone, document numbers). `validators` may add a pattern.
      let s = z.string();
      if (field.required) s = s.min(1, 'required');
      s = applyStringValidators(s, validators);
      return field.required ? s : optionalString(s);
    }

    case 'select-input': {
      // Cascading/dependent select — same value shape as `select`.
      const values = (field.options ?? []).map((o) => o.value);
      const base: ZodTypeAny =
        values.length > 0 ? z.enum(values as [string, ...string[]]) : z.string().min(1, 'required');
      return field.required ? base : optionalString(base);
    }

    case 'map': {
      // Geo point { lat, lng, address? } from a Leaflet marker.
      const point = z.object({
        lat: z.number(),
        lng: z.number(),
        address: z.string().optional(),
      });
      return field.required ? point : point.optional().nullable();
    }

    default:
      return z.unknown();
  }
}

/** Display-only node types that carry no validated value. */
const DISPLAY_ONLY = new Set(['section', 'message', 'title']);

/** Build the row schema for a repeatable (array/table) with min/max item bounds. */
function repeatableSchema(node: RepeatableNode): ZodTypeAny {
  const row = buildResponseSchema(node.fields);
  let arr: z.ZodArray<ZodTypeAny> = z.array(row);
  if (typeof node.minItems === 'number') arr = arr.min(node.minItems, `at least ${node.minItems} item(s)`);
  if (typeof node.maxItems === 'number') arr = arr.max(node.maxItems, `at most ${node.maxItems} item(s)`);
  return arr;
}

function collectShape(nodes: FormNode[], shape: Record<string, ZodTypeAny>): void {
  for (const node of nodes) {
    if (isRepeatableNode(node)) {
      // Value = array of row objects; validation recurses per row (R10).
      shape[node.name] = repeatableSchema(node);
    } else if (isStructuralNode(node)) {
      for (const group of childNodeGroups(node)) collectShape(group, shape);
    } else {
      const f = node as FormField;
      if (DISPLAY_ONLY.has(f.type)) continue;
      shape[f.name] = fieldSchema(f);
    }
  }
}

/**
 * Build a Zod object schema for a form response from its node tree. Walks layout
 * containers, validates each value leaf, and validates repeatables (array/table)
 * as `z.array` of their recursive row schema. Accepts a flat `FormField[]` too
 * (a subset of `FormNode[]`), so existing flat callers are unchanged.
 */
export function buildResponseSchema(fields: FormNode[]): z.ZodObject<Record<string, ZodTypeAny>> {
  const shape: Record<string, ZodTypeAny> = {};
  collectShape(fields, shape);
  return z.object(shape).strict();
}
