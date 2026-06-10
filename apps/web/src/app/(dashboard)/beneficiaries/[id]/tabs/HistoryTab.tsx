'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { EmptyState } from '@/components/EmptyState';
import { formatDate, formatTime } from '@/lib/format/datetime';
import { type HistoryEntry, listHistory } from '@/lib/api/beneficiary-detail';
import { ChangeDetailsModal } from './ChangeDetailsModal';
import { dayBucket, extractDiff, humanizeKey, OP_META, opKind } from './history-utils';

// Group consecutive entries (already sorted desc) by their UTC day bucket so the
// timeline can render TODAY / YESTERDAY / date headers.
function useDayGroups(entries: HistoryEntry[]) {
  return useMemo(() => {
    const now = new Date();
    const groups: Array<{ key: string; label: { kind: 'today' | 'yesterday' } | { kind: 'date'; date: string }; items: HistoryEntry[] }> = [];
    for (const e of entries) {
      const bucket = dayBucket(e.createdAt, now);
      const key = bucket.kind === 'date' ? formatDate(bucket.date) : bucket.kind;
      const last = groups.at(-1);
      if (last && last.key === key) last.items.push(e);
      else groups.push({ key, label: bucket, items: [e] });
    }
    return groups;
  }, [entries]);
}

// Consolidated audit timeline (D7/H1): the beneficiary's own trail UNIONed with
// its notes / documents / alerts / form-assignments, day-grouped with op-typed
// dots, actor names, an inline diff preview and a "View changes" detail modal.
export function HistoryTab({ beneficiaryId }: { beneficiaryId: string }) {
  const t = useTranslations('beneficiaries.history');
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [detail, setDetail] = useState<HistoryEntry | null>(null);

  const refreshFirstPage = useCallback(async () => {
    try {
      const page = await listHistory(beneficiaryId, { limit: 30 });
      setEntries(page.rows);
      setNextCursor(page.nextCursor);
    } catch {
      setEntries((prev) => prev ?? []);
    }
  }, [beneficiaryId]);

  useEffect(() => {
    let cancelled = false;
    setEntries(null);
    listHistory(beneficiaryId, { limit: 30 })
      .then((page) => { if (!cancelled) { setEntries(page.rows); setNextCursor(page.nextCursor); } })
      .catch(() => { if (!cancelled) { setEntries([]); setNextCursor(null); } });
    return () => { cancelled = true; };
  }, [beneficiaryId]);

  // Auto-refresh when the beneficiary is edited elsewhere (the edit modal lives
  // in a separate route). The audit row is written async by the worker, so we
  // refetch a few times on a stagger to reliably catch it once it lands.
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ id?: string }>).detail;
      if (detail?.id && detail.id !== beneficiaryId) return;
      for (const ms of [400, 1200, 2500]) timers.push(setTimeout(() => { refreshFirstPage(); }, ms));
    };
    // Backstop: refetch when the user returns to the page (e.g. after closing
    // the edit modal) so the timeline never shows stale data.
    const onVisible = () => { if (document.visibilityState === 'visible') refreshFirstPage(); };
    window.addEventListener('ga10:beneficiary-updated', onUpdated);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('ga10:beneficiary-updated', onUpdated);
      document.removeEventListener('visibilitychange', onVisible);
      for (const t of timers) clearTimeout(t);
    };
  }, [beneficiaryId, refreshFirstPage]);

  const loadOlder = useCallback(async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const page = await listHistory(beneficiaryId, { limit: 30, cursor: nextCursor });
      setEntries((prev) => [...(prev ?? []), ...page.rows]);
      setNextCursor(page.nextCursor);
    } catch {
      /* keep the cursor so the user can retry */
    } finally {
      setLoadingMore(false);
    }
  }, [beneficiaryId, nextCursor]);

  const groups = useDayGroups(entries ?? []);

  const dayLabel = (label: { kind: 'today' } | { kind: 'yesterday' } | { kind: 'date'; date: string }) =>
    label.kind === 'today' ? t('today') : label.kind === 'yesterday' ? t('yesterday') : formatDate(label.date);

  return (
    <div>
      <div className="mb-4">
        <h2 className="m-0 text-[17px] font-bold">{t('title')}</h2>
        <p className="m-0 mt-1 text-[13.5px] text-[var(--color-muted)]">{t('desc')}</p>
      </div>

      {entries === null ? (
        <p className="text-sm text-[var(--color-muted)]">{t('loading')}</p>
      ) : entries.length === 0 ? (
        <EmptyState icon="pi pi-history" title={t('emptyTitle')} description={t('emptyBody')} />
      ) : (
        <div className="rounded-xl border border-[var(--color-border)] bg-white p-5 shadow-sm">
          <div className="relative">
            {groups.map((group) => (
              <div key={group.key}>
                <div className="mb-3 mt-5 text-xs font-bold uppercase tracking-wide text-[var(--color-muted)] first:mt-0">
                  {dayLabel(group.label)}
                </div>
                {group.items.map((e) => {
                  const meta = OP_META[opKind(e.model, e.operation)];
                  const diff = extractDiff(e.diffJson);
                  const first = diff[0];
                  return (
                    <div key={e.id} className="tl-entry flex gap-3.5 pb-[18px]">
                      <div className={`relative z-[1] grid h-9 w-9 shrink-0 place-items-center rounded-full border-[3px] border-white shadow-sm ${meta.cls}`}>
                        <i className={`${meta.icon} text-sm`} aria-hidden />
                      </div>
                      <div className="flex-1 pt-0.5">
                        <div className="text-sm">
                          <b className="font-bold">{e.actor?.name ?? t('system')}</b>{' '}
                          {t.has(`op.${e.model}.${e.operation}`) ? t(`op.${e.model}.${e.operation}`) : t('op.fallback')}
                        </div>
                        <div className="mt-1 flex items-center gap-2.5 text-[12.5px] text-[var(--color-muted)]">
                          <i className="pi pi-clock text-[11px]" aria-hidden />
                          {formatTime(e.createdAt).slice(0, 5)}
                          {diff.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setDetail(e)}
                              className="inline-flex items-center gap-1 font-semibold text-[var(--color-primary)] hover:underline"
                            >
                              <i className="pi pi-list text-[11px]" aria-hidden />
                              {t('viewChanges', { count: diff.length })}
                            </button>
                          )}
                        </div>
                        {first && (
                          <div className="mt-2 rounded-md border border-[var(--color-border-2,#eef2f7)] bg-[var(--color-surface-2,#f8fafc)] px-3 py-2 text-[12.5px]">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="min-w-[90px] text-[var(--color-muted)]">
                                {t.has(`fields.${first.key}`) ? t(`fields.${first.key}`) : humanizeKey(first.key)}
                              </span>
                              {first.old && <span className="text-[var(--color-danger,#dc2626)] line-through">{first.old}</span>}
                              {first.old && <i className="pi pi-chevron-right text-[10px] opacity-50" aria-hidden />}
                              {first.new && <span className="font-semibold text-[var(--color-success,#16a34a)]">{first.new}</span>}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          {nextCursor && (
            <div className="pt-2 text-center">
              <Button
                label={loadingMore ? t('loadingMore') : t('loadOlder')}
                icon={loadingMore ? 'pi pi-spin pi-spinner' : 'pi pi-refresh'}
                size="small"
                severity="secondary"
                outlined
                disabled={loadingMore}
                onClick={loadOlder}
              />
            </div>
          )}
        </div>
      )}

      {detail && <ChangeDetailsModal entry={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}
