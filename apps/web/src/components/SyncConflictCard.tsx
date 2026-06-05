'use client';

// CONFL-002 — <SyncConflictCard />.
//
// Extracted from sync/conflicts-client.tsx (previously inline). Renders one card
// per conflicted entity with a 3-way diff (Base / Server / Yours) for each
// conflicting field and a per-field picker:
//   - Keep server      → resolution 'kept_current'
//   - Overwrite        → resolution 'accepted_proposed' (value = proposed)
//   - Merge…           → reveal an editor; Apply enqueues 'merged' with the
//                        user-edited value (parsed as JSON, falling back to the
//                        raw string).
//
// The card is presentational: it never calls the API or the sync engine
// directly. The parent passes `onResolve(conflict, resolution, value?)`.
import { useState } from 'react';
import { useTranslations } from 'next-intl';

export interface FieldConflict {
  id: string;
  opId: string;
  field: string;
  baseValue: unknown;
  currentValue: unknown;
  proposedValue: unknown;
  detectedAt: string;
  resolvedAt: string | null;
}

export interface GroupedConflict {
  entityType: string;
  entityId: string;
  fields: FieldConflict[];
}

export type CardResolution = 'kept_current' | 'accepted_proposed' | 'merged';

export interface SyncConflictCardProps {
  conflict: GroupedConflict;
  busyId: string | null;
  onResolve: (field: FieldConflict, resolution: CardResolution, value?: unknown) => void;
}

function format(v: unknown): string {
  if (v === null || v === undefined) return '∅';
  if (typeof v === 'string') return v;
  return JSON.stringify(v);
}

/** Parse merge editor text as JSON; fall back to the raw string on parse error. */
function parseMergeValue(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export function SyncConflictCard({ conflict, busyId, onResolve }: SyncConflictCardProps) {
  const t = useTranslations('dashboardPages.sync');
  const [mergeField, setMergeField] = useState<string | null>(null);
  const [mergeText, setMergeText] = useState('');

  function startMerge(f: FieldConflict) {
    setMergeField(f.field);
    setMergeText(typeof f.proposedValue === 'string' ? f.proposedValue : format(f.proposedValue));
  }

  function applyMerge(f: FieldConflict) {
    onResolve(f, 'merged', parseMergeValue(mergeText));
    setMergeField(null);
  }

  const entityLabel = `${conflict.entityType} #${conflict.entityId.slice(0, 8)}`;

  return (
    <section
      aria-label={t('ariaConflict', { entity: entityLabel })}
      className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-bg)] p-4"
    >
      <header className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <strong className="text-[var(--color-fg)]">{conflict.entityType}</strong>
          <span className="text-sm text-[var(--color-muted)]"> · {conflict.entityId.slice(0, 8)}</span>
        </div>
        {conflict.fields[0] && (
          <span className="text-xs text-[var(--color-muted)]">
            {t('detected', { date: new Date(conflict.fields[0].detectedAt).toLocaleString() })}
          </span>
        )}
      </header>

      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {conflict.fields.map((f) => {
          const busy = busyId === f.id;
          const merging = mergeField === f.field;
          return (
            <li
              key={f.id}
              className="flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--color-border)] p-3"
            >
              <div className="text-sm">
                {t('field')}: <code>{f.field}</code>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <DiffCell label={t('base')} value={format(f.baseValue)} />
                <DiffCell label={t('server')} value={format(f.currentValue)} />
                <DiffCell label={t('yours')} value={format(f.proposedValue)} />
              </div>

              {merging ? (
                <div className="flex flex-col gap-2">
                  <p className="m-0 text-xs text-[var(--color-muted)]">{t('mergeHint')}</p>
                  <textarea
                    aria-label={`${f.field} ${t('merge')}`}
                    className="min-h-[64px] w-full rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-bg)] p-2 font-mono text-sm text-[var(--color-fg)]"
                    value={mergeText}
                    onChange={(e) => setMergeText(e.target.value)}
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => applyMerge(f)}
                      className="rounded-[var(--radius)] border-none bg-[var(--color-primary)] px-2.5 py-1.5 text-sm text-[var(--color-primary-fg)]"
                    >
                      {t('apply')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMergeField(null)}
                      className="rounded-[var(--radius)] border border-[var(--color-border)] bg-transparent px-2.5 py-1.5 text-sm text-[var(--color-fg)]"
                    >
                      {t('cancel')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onResolve(f, 'kept_current')}
                    className="rounded-[var(--radius)] border border-[var(--color-border)] bg-transparent px-2.5 py-1.5 text-sm text-[var(--color-fg)]"
                  >
                    {t('keepServer')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onResolve(f, 'accepted_proposed', f.proposedValue)}
                    className="rounded-[var(--radius)] border-none bg-[var(--color-primary)] px-2.5 py-1.5 text-sm text-[var(--color-primary-fg)]"
                  >
                    {t('overwrite')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => startMerge(f)}
                    className="rounded-[var(--radius)] border border-[var(--color-border)] bg-transparent px-2.5 py-1.5 text-sm text-[var(--color-fg)]"
                  >
                    {t('merge')}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function DiffCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-[var(--radius)] border border-[var(--color-border)] p-2">
      <span className="text-xs font-semibold text-[var(--color-muted)]">{label}</span>
      <pre className="m-0 whitespace-pre-wrap break-words text-[13px] text-[var(--color-fg)]">{value}</pre>
    </div>
  );
}
