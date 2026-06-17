'use client';

// `<StaleSyncGuard>` — forces a full re-sync when the server flags the client's
// cached data as too old, gated on unsaved changes.
//
// The sync engine emits `sync_required` when a pull response carries
// `syncRequired: true` (the client's cursor is past the server's reconcile
// horizon). `syncStore` mirrors that into a `syncRequired` flag, which this
// app-wide guard watches. Two stages, both blocking modals:
//
//   A. syncRequired && unsaved changes → warn and BLOCK the re-sync. The only
//      action ("Review my changes") steps the user back to their form so they
//      can save or discard via its own controls; we never auto-discard. The
//      moment the global dirty registry clears, we advance to stage B.
//   B. syncRequired && clean → a non-dismissable "refreshing" modal that runs
//      `resync()` (flush → reset cursors → full re-pull) and clears the flag.
//
// Mounted once in `<Providers>` so it covers every authenticated surface.
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { ProgressSpinner } from 'primereact/progressspinner';
import { AppDialog } from '@/components/ui/AppDialog';
import { getSyncClient } from '@/lib/sync/sync.client';
import { useHasUnsavedChanges } from '@/store/dirtyStore';
import { useSyncStore } from '@/store/syncStore';

export function StaleSyncGuard() {
  const t = useTranslations('sync.required');
  const syncRequired = useSyncStore((s) => s.syncRequired);
  const clearSyncRequired = useSyncStore((s) => s.clearSyncRequired);
  const hasUnsavedChanges = useHasUnsavedChanges();

  // Per-episode local UI state. `deferred` hides the stage-A warning so the user
  // can reach their form; `resyncing` keeps stage B latched once it starts.
  const [deferred, setDeferred] = useState(false);
  const [resyncing, setResyncing] = useState(false);
  const startedRef = useRef(false);

  // Reset everything when the flag clears so the next episode starts fresh.
  useEffect(() => {
    if (!syncRequired) {
      setDeferred(false);
      setResyncing(false);
      startedRef.current = false;
    }
  }, [syncRequired]);

  // Stage B trigger: flag set AND nothing dirty → run the forced re-sync once.
  useEffect(() => {
    if (!syncRequired || hasUnsavedChanges || startedRef.current) return;
    startedRef.current = true;
    setResyncing(true);
    let cancelled = false;
    void (async () => {
      try {
        await getSyncClient().resync();
      } catch {
        // Best-effort: if the device is still stale the next pull tick re-flags
        // syncRequired and we run again. Clearing avoids trapping the user.
      } finally {
        if (!cancelled) clearSyncRequired();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [syncRequired, hasUnsavedChanges, clearSyncRequired]);

  if (!syncRequired) return null;

  // Stage A — unsaved changes block the re-sync until the user resolves them.
  if (hasUnsavedChanges && !resyncing) {
    if (deferred) return null; // user stepped out to save/discard; re-arm when clean
    return (
      <AppDialog
        visible
        onHide={() => undefined}
        closable={false}
        dismissableMask={false}
        closeOnEscape={false}
        style={{ width: 420 }}
        header={t('title')}
      >
        <p className="text-sm text-[var(--color-text-muted,#475569)]">{t('unsavedMessage')}</p>
        <div className="mt-4 flex justify-end">
          <Button label={t('reviewChanges')} onClick={() => setDeferred(true)} />
        </div>
      </AppDialog>
    );
  }

  // Stage B — clean: block the UI while the forced re-sync runs.
  return (
    <AppDialog
      visible
      onHide={() => undefined}
      closable={false}
      dismissableMask={false}
      closeOnEscape={false}
      style={{ width: 420 }}
      header={t('refreshingTitle')}
    >
      <div className="flex items-center gap-3">
        <ProgressSpinner style={{ width: 32, height: 32 }} strokeWidth="4" />
        <p className="text-sm text-[var(--color-text-muted,#475569)]">{t('refreshingMessage')}</p>
      </div>
    </AppDialog>
  );
}
