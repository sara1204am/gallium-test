// Pure presentation helpers for the consolidated History timeline. Kept free of
// React/i18n so they can be unit-tested and reused by both the tab and the
// change-details modal. All user-visible STRINGS are resolved by the caller
// (via next-intl); these helpers only return stable keys + structured data.

export type OpKind = 'create' | 'update' | 'delete' | 'upload' | 'assign' | 'note' | 'send';

export interface OpMeta {
  icon: string;
  /** Tailwind bg + text classes for the timeline dot. */
  cls: string;
}

// Dot icon + colour per op kind — mirrors the prototype's `opMeta` palette.
export const OP_META: Record<OpKind, OpMeta> = {
  create: { icon: 'pi pi-check-circle', cls: 'bg-emerald-50 text-emerald-600' },
  update: { icon: 'pi pi-pencil', cls: 'bg-sky-50 text-sky-600' },
  delete: { icon: 'pi pi-trash', cls: 'bg-red-50 text-red-600' },
  upload: { icon: 'pi pi-upload', cls: 'bg-violet-50 text-violet-600' },
  assign: { icon: 'pi pi-clipboard', cls: 'bg-indigo-50 text-indigo-600' },
  note: { icon: 'pi pi-comment', cls: 'bg-emerald-50 text-emerald-600' },
  send: { icon: 'pi pi-send', cls: 'bg-amber-50 text-amber-600' },
};

// Map (model, operation) → a visual kind. A delete is always a delete; the rest
// vary by the sub-entity so an upload looks different from a profile edit.
export function opKind(model: string, operation: string): OpKind {
  if (operation === 'delete') return 'delete';
  switch (model) {
    case 'dms':
      return operation === 'create' ? 'upload' : 'update';
    case 'alert':
      return operation === 'create' ? 'send' : 'update';
    case 'beneficiary_form_assignment':
      return operation === 'create' ? 'assign' : 'update';
    case 'beneficiary_note':
      return operation === 'create' ? 'note' : 'update';
    default:
      return operation === 'create' ? 'create' : 'update';
  }
}

export interface DiffRow {
  key: string;
  old: string;
  new: string;
}

// Secrets must never reach the audit timeline (security.md), plus bookkeeping
// columns that change on every write and carry no meaning for a human reader.
const REDACTED_KEYS = new Set([
  'password', 'passwordHash', 'passwordChangedAt',
  'updatedAt', 'createdAt', 'softDelete', 'objectField',
]);

function stringifyValue(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  if (Array.isArray(v)) return v.map((x) => stringifyValue(x)).filter(Boolean).join(', ');
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

// Turn an `entity_audit_log.diffJson` into ordered FIELD | old → new rows.
// - create/upload: `{ data }` → new only (old empty).
// - update:        `{ data, before }` → before[k] (old) vs data[k] (new).
// - delete:        `{ before }` → the removed values shown as old.
export function extractDiff(diffJson: unknown): DiffRow[] {
  if (!diffJson || typeof diffJson !== 'object') return [];
  const d = diffJson as { data?: unknown; before?: unknown };
  const data = d.data && typeof d.data === 'object' ? (d.data as Record<string, unknown>) : null;
  const before = d.before && typeof d.before === 'object' ? (d.before as Record<string, unknown>) : null;

  if (data) {
    // The form re-submits every field on each save, so `data` carries all of
    // them. When a `before` snapshot exists we keep only the fields that
    // actually changed (old ≠ new); without it (legacy rows) we can't compare,
    // so we surface every non-empty field.
    const hasBefore = before !== null;
    return Object.keys(data)
      .filter((k) => !REDACTED_KEYS.has(k))
      .map((k) => ({ key: k, old: stringifyValue(before?.[k]), new: stringifyValue(data[k]) }))
      .filter((r) => (hasBefore ? r.old !== r.new : r.old !== '' || r.new !== ''));
  }
  if (before) {
    return Object.keys(before)
      .filter((k) => !REDACTED_KEYS.has(k))
      .map((k) => ({ key: k, old: stringifyValue(before[k]), new: '' }))
      .filter((r) => r.old !== '');
  }
  return [];
}

// Read a single field from a diff (data wins over before) — used for the modal
// subtitle (e.g. a document's category).
export function diffValue(diffJson: unknown, key: string): string {
  if (!diffJson || typeof diffJson !== 'object') return '';
  const d = diffJson as { data?: Record<string, unknown>; before?: Record<string, unknown> };
  return stringifyValue(d.data?.[key] ?? d.before?.[key]);
}

// Generic camelCase / snake_case → "Title case" fallback for field labels that
// have no explicit i18n entry. Strips a trailing `Ct` (catalog ref) and `Id`.
export function humanizeKey(key: string): string {
  const stripped = key.replace(/Ct$/, '').replace(/Id$/, '');
  const words = stripped
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  if (!words) return key;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export type DayBucket = { kind: 'today' } | { kind: 'yesterday' } | { kind: 'date'; date: string };

function utcMidnight(d: Date): number {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

// Bucket an ISO timestamp relative to `now` (UTC day boundaries, matching
// `formatDate`). Returns a stable token the component renders with i18n.
export function dayBucket(iso: string, now: Date): DayBucket {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { kind: 'date', date: iso };
  const dayMs = 86_400_000;
  const diff = (utcMidnight(now) - utcMidnight(d)) / dayMs;
  if (diff <= 0) return { kind: 'today' };
  if (diff === 1) return { kind: 'yesterday' };
  return { kind: 'date', date: iso };
}
