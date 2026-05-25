'use client';

import type { FormField } from '@ga10/shared';
import type { CatalogOption } from '../types';

// REQ-14: shared primitives used by every viewComponent. Keep these intentionally
// plain — read-only views must not depend on PrimeReact, so a print/PDF render
// can hydrate them without the full theme.

export function ViewText({ value }: { value: unknown }) {
  const s = value == null || value === '' ? '—' : String(value);
  return <span className="form-view-text">{s}</span>;
}

export function ViewMultiline({ value }: { value: unknown }) {
  const s = value == null || value === '' ? '—' : String(value);
  return (
    <span className="form-view-multiline" style={{ whiteSpace: 'pre-wrap' }}>
      {s}
    </span>
  );
}

export function ViewBoolean({ value }: { value: unknown }) {
  const on = Boolean(value);
  return (
    <span
      className={`form-view-boolean ${on ? 'is-on' : 'is-off'}`}
      data-state={on ? 'on' : 'off'}
    >
      {on ? '✓' : '—'}
    </span>
  );
}

export function lookupOptionLabel(
  field: FormField,
  value: unknown,
  catalogs?: Record<string, CatalogOption[]>,
): string {
  if (value == null || value === '') return '—';
  const catalogKey = field.catalog?.catalog;
  const options: CatalogOption[] = [
    ...((field.options ?? []) as CatalogOption[]),
    ...(catalogKey && catalogs?.[catalogKey] ? catalogs[catalogKey] : []),
  ];
  const match = options.find((o) => o.value === value || o.code === value || o.uid === value);
  return match?.label ?? String(value);
}

export function ViewOption({
  field,
  value,
  catalogs,
}: {
  field: FormField;
  value: unknown;
  catalogs?: Record<string, CatalogOption[]>;
}) {
  return <span className="form-view-option">{lookupOptionLabel(field, value, catalogs)}</span>;
}

export function ViewOptionList({
  field,
  value,
  catalogs,
}: {
  field: FormField;
  value: unknown;
  catalogs?: Record<string, CatalogOption[]>;
}) {
  const arr = Array.isArray(value) ? value : [];
  if (arr.length === 0) return <span className="form-view-option-list">—</span>;
  return (
    <ul className="form-view-option-list">
      {arr.map((v, i) => (
        <li key={`${String(v)}-${i}`}>{lookupOptionLabel(field, v, catalogs)}</li>
      ))}
    </ul>
  );
}

export function ViewFile({ value }: { value: unknown }) {
  if (!value) return <span className="form-view-file">—</span>;
  if (typeof value === 'string') {
    return (
      <a className="form-view-file" href={value}>
        {value.split('/').pop()}
      </a>
    );
  }
  if (typeof value === 'object' && value && 'name' in (value as Record<string, unknown>)) {
    return <span className="form-view-file">{String((value as { name: unknown }).name)}</span>;
  }
  return <span className="form-view-file">file</span>;
}

export function ViewImage({ value }: { value: unknown }) {
  if (!value) return <span className="form-view-image">—</span>;
  const src =
    typeof value === 'string'
      ? value
      : typeof value === 'object' && value && 'src' in (value as Record<string, unknown>)
        ? String((value as { src: unknown }).src)
        : null;
  if (!src) return <span className="form-view-image">image</span>;
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img className="form-view-image" src={src} alt="" style={{ maxWidth: 240, maxHeight: 160 }} />
  );
}

export function ViewSignature({ value }: { value: unknown }) {
  if (!value || typeof value !== 'string') return <span className="form-view-signature">—</span>;
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img
      className="form-view-signature"
      src={value}
      alt="signature"
      style={{ maxWidth: 240, maxHeight: 80, border: '1px solid var(--color-border)' }}
    />
  );
}
