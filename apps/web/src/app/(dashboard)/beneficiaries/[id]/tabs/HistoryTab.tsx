'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/EmptyState';
import { type HistoryEntry, listHistory } from '@/lib/api/beneficiary-detail';

const OP_UPDATE = { icon: 'pi pi-pencil', cls: 'bg-sky-50 text-sky-600' };
const OP_META: Record<string, { icon: string; cls: string }> = {
  create: { icon: 'pi pi-check-circle', cls: 'bg-emerald-50 text-emerald-600' },
  update: OP_UPDATE,
  delete: { icon: 'pi pi-trash', cls: 'bg-red-50 text-red-600' },
};

// Consolidated audit timeline (D7/H1). v1 shows the beneficiary's own audit
// entries (entity_audit_log model='beneficiary'); a UNION across note/dms/alert
// sub-entities is a documented follow-up (see AGENTS.md).
export function HistoryTab({ beneficiaryId }: { beneficiaryId: string }) {
  const t = useTranslations('beneficiaries.history');
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    listHistory(beneficiaryId, 30)
      .then((rows) => { if (!cancelled) setEntries(rows); })
      .catch(() => { if (!cancelled) setEntries([]); });
    return () => { cancelled = true; };
  }, [beneficiaryId]);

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
          {entries.map((e) => {
            const meta = OP_META[e.operation] ?? OP_UPDATE;
            return (
              <div key={e.id} className="tl-entry flex gap-3.5 pb-5">
                <div className={`relative z-[1] grid h-9 w-9 shrink-0 place-items-center rounded-full border-[3px] border-white shadow-sm ${meta.cls}`}>
                  <i className={`${meta.icon} text-sm`} aria-hidden />
                </div>
                <div className="flex-1 pt-0.5">
                  <div className="text-sm">
                    <b className="font-bold">{e.userId ? `${e.userId.slice(0, 8)}…` : t('system')}</b>{' '}
                    {t.has(`op.${e.operation}`) ? t(`op.${e.operation}`) : e.operation}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2.5 text-[12.5px] text-[var(--color-muted)]">
                    <i className="pi pi-clock text-[11px]" aria-hidden />
                    {new Date(e.createdAt).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
