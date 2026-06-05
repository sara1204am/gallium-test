'use client';

// CONFL-002 — conflicts list client.
//
// Loads unresolved conflicts, groups the flat per-field rows by entity, and
// renders one <SyncConflictCard /> per entity (the per-conflict UI was inline
// here before; it now lives in the extracted card component). On resolve it
// POSTs to /api/sync/conflicts/:id/resolve and, for overwrite/merge, enqueues a
// follow-up op via the sync engine that writes the chosen value.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { syncEngine } from '@/lib/sync/sync-engine';
import { readCsrf } from '@/lib/csrf';
import type { SyncEntityType } from '@/lib/db/offline-db';
import {
  type CardResolution,
  type FieldConflict,
  type GroupedConflict,
  SyncConflictCard,
} from '@/components/SyncConflictCard';

interface ServerConflict {
  id: string;
  opId: string;
  entityType: string;
  entityId: string;
  field: string;
  baseValue: unknown;
  currentValue: unknown;
  proposedValue: unknown;
  detectedAt: string;
  resolvedAt: string | null;
}

// Entity types the local sync engine can currently enqueue a follow-up op for.
// The engine's queueOp accepts only 'beneficiary' today (offline-db
// SyncEntityType); other writable entities resolve server-side without a local
// follow-up until the engine widens. The card still renders every entity type.
const QUEUEABLE: ReadonlySet<string> = new Set<SyncEntityType>(['beneficiary']);

function groupConflicts(rows: ServerConflict[]): GroupedConflict[] {
  const groups = new Map<string, GroupedConflict>();
  for (const r of rows) {
    const key = `${r.entityType}::${r.entityId}`;
    let group = groups.get(key);
    if (!group) {
      group = { entityType: r.entityType, entityId: r.entityId, fields: [] };
      groups.set(key, group);
    }
    const field: FieldConflict = {
      id: r.id,
      opId: r.opId,
      field: r.field,
      baseValue: r.baseValue,
      currentValue: r.currentValue,
      proposedValue: r.proposedValue,
      detectedAt: r.detectedAt,
      resolvedAt: r.resolvedAt,
    };
    group.fields.push(field);
  }
  return [...groups.values()];
}

export function ConflictsClient() {
  const t = useTranslations('dashboardPages');
  const [items, setItems] = useState<ServerConflict[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch('/api/sync/conflicts', { credentials: 'include' });
    if (!res.ok) {
      setError(t('sync.loadError'));
      return;
    }
    const body = (await res.json()) as { items: ServerConflict[] };
    setItems(body.items);
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const resolve = useCallback(
    async (
      group: GroupedConflict,
      field: FieldConflict,
      resolution: CardResolution,
      value?: unknown,
    ) => {
      setBusyId(field.id);
      setError(null);
      try {
        const res = await fetch(`/api/sync/conflicts/${field.id}/resolve`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCsrf() },
          body: JSON.stringify({ resolution, value }),
        });
        if (!res.ok) {
          setError(t('sync.resolveError'));
          return;
        }
        // For overwrite/merge, enqueue a follow-up op that writes the user's pick
        // (only for writable entity types). Best-effort: the user can also retry
        // from the record page.
        if (
          (resolution === 'accepted_proposed' || resolution === 'merged') &&
          QUEUEABLE.has(group.entityType)
        ) {
          try {
            await syncEngine.queueOp({
              entityType: group.entityType as SyncEntityType,
              entityId: group.entityId,
              kind: 'update',
              fields: { [field.field]: value },
              baseVersion: null,
            });
          } catch {
            // swallow — follow-up is best-effort
          }
        }
        await load();
      } finally {
        setBusyId(null);
      }
    },
    [load, t],
  );

  const grouped = useMemo(() => (items ? groupConflicts(items) : []), [items]);

  if (error) return <p className="text-sm text-[var(--color-danger)]">{error}</p>;
  if (items === null) return <p className="text-sm text-[var(--color-muted)]">{t('sync.loading')}</p>;
  if (items.length === 0) return <p className="text-sm text-[var(--color-muted)]">{t('sync.empty')}</p>;

  return (
    <ul className="m-0 flex list-none flex-col gap-4 p-0">
      {grouped.map((group) => (
        <li key={`${group.entityType}::${group.entityId}`}>
          <SyncConflictCard
            conflict={group}
            busyId={busyId}
            onResolve={(field, resolution, value) => void resolve(group, field, resolution, value)}
          />
        </li>
      ))}
    </ul>
  );
}
