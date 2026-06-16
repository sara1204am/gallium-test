'use client';

import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { useTranslations } from 'next-intl';
import type { HistoryEntry } from '@/lib/api/beneficiary-detail';
import { diffValue, extractDiff, humanizeKey, OP_META, opKind } from './history-utils';

// "Change details" modal — the full FIELD | old | new diff table for one audit
// entry, with an op badge, the source table + id. Opened from a timeline entry's
// "View changes N" button.
export function ChangeDetailsModal({ entry, onClose }: { entry: HistoryEntry; onClose: () => void }) {
  const t = useTranslations('beneficiaries.history');
  const kind = opKind(entry.model, entry.operation);
  const meta = OP_META[kind];
  const rows = extractDiff(entry.diffJson);

  const modelLabel = t.has(`model.${entry.model}`) ? t(`model.${entry.model}`) : entry.model;
  // Documents carry a category that contextualises the change (e.g. "Academic").
  const category = entry.model === 'dms' ? diffValue(entry.diffJson, 'categoryCt') : '';
  const subtitle = category ? `${modelLabel} · ${category}` : modelLabel;
  const badge = t.has(`badge.${kind}`) ? t(`badge.${kind}`) : entry.operation.toUpperCase();
  const label = (key: string) => (t.has(`fields.${key}`) ? t(`fields.${key}`) : humanizeKey(key));

  return (
    <Dialog
      visible
      onHide={onClose}
      header={
        <div>
          <div className="text-[17px] font-bold">{t('changeDetails')}</div>
          <div className="mt-0.5 text-[12.5px] font-normal text-[var(--color-muted)]">{subtitle}</div>
        </div>
      }
      style={{ width: '40rem' }}
      breakpoints={{ '640px': '95vw' }}
      footer={<Button label={t('close')} severity="secondary" outlined onClick={onClose} />}
    >
      {/* Banner: actor + sentence + op badge */}
      <div className="mb-4 flex items-start gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2,#f8fafc)] px-3.5 py-3">
        <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${meta.cls}`}>
          <i className={`${meta.icon} text-sm`} aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm">
            <b className="font-bold">{entry.actor?.name ?? t('system')}</b>
            {entry.actor?.email ? (
              <span className="text-[var(--color-muted)]"> · {entry.actor.email}</span>
            ) : null}{' '}
            {t.has(`op.${entry.model}.${entry.operation}`) ? t(`op.${entry.model}.${entry.operation}`) : t('op.fallback')}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-[var(--color-muted)]">
            <span className="inline-flex h-[18px] items-center rounded bg-[var(--color-border-2,#eef2f7)] px-1.5 font-mono">{t('auditRef')}</span>
            <span className="font-mono">{entry.id}</span>
          </div>
        </div>
        <span className="inline-flex h-[22px] shrink-0 items-center rounded-full bg-[var(--color-primary-soft,#eff4ff)] px-2.5 text-[11px] font-bold uppercase tracking-wide text-[var(--color-primary)]">
          {badge}
        </span>
      </div>

      {/* Diff table */}
      {rows.length === 0 ? (
        <p className="text-sm text-[var(--color-muted)]">{t('noFields')}</p>
      ) : (
        <div className="overflow-hidden rounded-lg border border-[var(--color-border)]">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="bg-[var(--color-surface-2,#f8fafc)] text-left text-[11.5px] uppercase tracking-wide text-[var(--color-muted)]">
                <th className="w-1/4 px-3 py-2 font-semibold">{t('field')}</th>
                <th className="px-3 py-2 font-semibold">{t('oldValue')}</th>
                <th className="px-3 py-2 font-semibold">{t('newValue')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-t border-[var(--color-border-2,#eef2f7)] align-top">
                  <td className="px-3 py-2 font-medium text-[var(--color-muted)]">{label(r.key)}</td>
                  <td className="px-3 py-2">
                    {r.old ? (
                      <span className="text-[var(--color-danger,#dc2626)] line-through">{r.old}</span>
                    ) : (
                      <span className="italic text-[var(--color-muted)]">{t('empty')}</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {r.new ? (
                      <span className="font-semibold text-[var(--color-success,#16a34a)]">{r.new}</span>
                    ) : (
                      <span className="italic text-[var(--color-muted)]">{t('empty')}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Dialog>
  );
}
