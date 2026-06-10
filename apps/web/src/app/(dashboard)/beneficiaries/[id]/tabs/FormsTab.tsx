'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/EmptyState';

interface Assignment {
  id: string;
  formName: string;
  status: string;
  assignedAt: string;
  dueAt: string | null;
}

const STATUS_STYLE: Record<string, string> = {
  completed: 'bg-emerald-100 text-emerald-700',
  in_progress: 'bg-sky-100 text-sky-700',
};

// Custom forms assigned to this beneficiary (D3). The full assign / open-token /
// complete / unassign workflow lives on the dedicated forms page; this tab lists
// the assignments and links to it.
export function FormsTab({ beneficiaryId }: { beneficiaryId: string }) {
  const t = useTranslations('beneficiaries.forms');
  const [items, setItems] = useState<Assignment[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/beneficiaries/${beneficiaryId}/forms`, { credentials: 'include' })
      .then((r) => (r.ok ? (r.json() as Promise<{ items: Assignment[] }>) : { items: [] }))
      .then((d) => { if (!cancelled) setItems(d.items ?? []); })
      .catch(() => { if (!cancelled) setItems([]); });
    return () => { cancelled = true; };
  }, [beneficiaryId]);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3.5">
        <div>
          <h2 className="m-0 text-[17px] font-bold">{t('title')}</h2>
          <p className="m-0 mt-1 text-[13.5px] text-[var(--color-muted)]">{t('desc')}</p>
        </div>
        <Link href={`/beneficiaries/${beneficiaryId}/forms`}>
          <Button label={t('manage')} icon="pi pi-external-link" />
        </Link>
      </div>

      {items === null ? (
        <p className="text-sm text-[var(--color-muted)]">{t('loading')}</p>
      ) : items.length === 0 ? (
        <EmptyState
          icon="pi pi-clipboard"
          title={t('emptyTitle')}
          description={t('emptyBody')}
          action={<Link href={`/beneficiaries/${beneficiaryId}/forms`}><Button label={t('assign')} icon="pi pi-plus" outlined /></Link>}
        />
      ) : (
        <div className="flex flex-col gap-2.5">
          {items.map((f) => (
            <div key={f.id} className="flex items-center gap-3.5 rounded-lg border border-[var(--color-border)] bg-white px-4 py-3.5">
              <div className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-lg bg-[#eef2ff] text-[#4f46e5]">
                <i className="pi pi-clipboard" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{f.formName}</div>
                <div className="mt-0.5 text-[12.5px] text-[var(--color-muted)]">
                  {t('assignedOn', { date: f.assignedAt.slice(0, 10) })}
                  {f.dueAt ? ` · ${t('due', { date: f.dueAt.slice(0, 10) })}` : ''}
                </div>
              </div>
              <span className={`inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold ${STATUS_STYLE[f.status] ?? 'bg-amber-100 text-amber-700'}`}>
                {t.has(`status.${f.status}`) ? t(`status.${f.status}`) : f.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
