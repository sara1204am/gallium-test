'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Dropdown } from 'primereact/dropdown';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { EmptyState } from '@/components/EmptyState';
import { type BeneficiaryAlert, listBeneficiaryAlerts } from '@/lib/api/beneficiary-detail';

interface AlertsTabProps {
  beneficiaryId: string;
  officeId: string | null;
  officeName: string | null;
}

const PRIORITY: Record<number, string> = { 3: 'bg-red-100 text-red-700', 2: 'bg-amber-100 text-amber-700', 1: 'bg-slate-100 text-slate-500' };

function readCsrf(): string {
  if (typeof document === 'undefined') return '';
  for (const p of document.cookie.split(';')) {
    const [k, ...rest] = p.trim().split('=');
    if (k === 'ga10_csrf') return decodeURIComponent(rest.join('='));
  }
  return '';
}

// Per-beneficiary alerts (D5/A2/A3). Recipients default to the beneficiary's
// office team so a reminder reaches everyone who manages them.
export function AlertsTab({ beneficiaryId, officeId, officeName }: AlertsTabProps) {
  const t = useTranslations('beneficiaries.alerts');
  const toast = useToast();
  const [alerts, setAlerts] = useState<BeneficiaryAlert[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ title: '', content: '', priority: 2 });

  const load = useCallback(() => {
    listBeneficiaryAlerts(beneficiaryId).then(setAlerts).catch(() => setAlerts([]));
  }, [beneficiaryId]);
  useEffect(() => { load(); }, [load]);

  const priorityLabel = (p: number) => (p === 3 ? t('high') : p === 2 ? t('medium') : t('low'));

  const submit = async () => {
    if (!officeId || !form.title.trim() || !form.content.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/beneficiaries/${beneficiaryId}/alerts`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'x-csrf-token': readCsrf() },
        body: JSON.stringify({
          title: form.title.trim(),
          content: form.content.trim(),
          priority: form.priority,
          type: 1,
          recipients: [{ type: 'office', id: officeId }],
        }),
      });
      if (!res.ok) throw new Error('create_failed');
      toast.success(t('scheduled'));
      setCreating(false);
      setForm({ title: '', content: '', priority: 2 });
      load();
    } catch {
      toast.error(t('createFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3.5">
        <div>
          <h2 className="m-0 text-[17px] font-bold">{t('title')}</h2>
          <p className="m-0 mt-1 text-[13.5px] text-[var(--color-muted)]">{t('desc')}</p>
        </div>
        <Button label={t('new')} icon="pi pi-plus" disabled={!officeId} onClick={() => setCreating(true)} />
      </div>

      {alerts === null ? (
        <p className="text-sm text-[var(--color-muted)]">{t('loading')}</p>
      ) : alerts.length === 0 ? (
        <EmptyState icon="pi pi-bell" title={t('emptyTitle')} description={t('emptyBody')}
          action={officeId ? <Button label={t('new')} icon="pi pi-plus" outlined onClick={() => setCreating(true)} /> : undefined} />
      ) : (
        <div className="flex flex-col gap-2.5">
          {alerts.map((a) => (
            <div key={a.id} className="flex items-center gap-3.5 rounded-lg border border-[var(--color-border)] bg-white px-4 py-3.5">
              <div className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-lg bg-[var(--color-primary-soft,#eff4ff)] text-[var(--color-primary)]">
                <i className="pi pi-bell" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-semibold">
                  {a.title}
                  {a.sent && <span className="inline-flex h-5 items-center rounded-full bg-emerald-100 px-2 text-[11px] font-semibold text-emerald-700">{t('sent')}</span>}
                </div>
                <div className="mt-0.5 text-[12.5px] text-[var(--color-muted)]">{a.content}</div>
                <div className="mt-1 flex gap-3.5 text-[12.5px] text-[var(--color-muted)]">
                  {a.scheduledAt && <span><i className="pi pi-calendar mr-1 text-[11px]" />{a.scheduledAt.slice(0, 16).replace('T', ' ')}</span>}
                  <span><i className="pi pi-users mr-1 text-[11px]" />{t('recipients', { count: a.recipientCount })}</span>
                </div>
              </div>
              <span className={`inline-flex h-[22px] items-center rounded-full px-2.5 text-xs font-semibold ${PRIORITY[a.priority] ?? PRIORITY[1]}`}>
                {priorityLabel(a.priority)}
              </span>
            </div>
          ))}
        </div>
      )}

      <Dialog
        visible={creating}
        onHide={() => setCreating(false)}
        header={t('newTitle')}
        style={{ width: '34rem' }}
        breakpoints={{ '640px': '95vw' }}
        footer={
          <div className="flex justify-end gap-2">
            <Button label={t('cancel')} severity="secondary" outlined onClick={() => setCreating(false)} disabled={saving} />
            <Button label={t('schedule')} icon="pi pi-bell" loading={saving} disabled={!form.title.trim() || !form.content.trim()} onClick={submit} />
          </div>
        }
      >
        <p className="mb-3 text-sm text-[var(--color-muted)]">{t('recipientsHint', { office: officeName ?? t('thisOffice') })}</p>
        <label className="mb-1.5 block text-[13px] font-semibold">{t('titleLabel')}</label>
        <InputText value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} className="mb-3 w-full" placeholder={t('titlePlaceholder')} />
        <label className="mb-1.5 block text-[13px] font-semibold">{t('messageLabel')}</label>
        <InputTextarea value={form.content} onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))} rows={4} className="mb-3 w-full" placeholder={t('messagePlaceholder')} />
        <label htmlFor="alert-priority" className="mb-1.5 block text-[13px] font-semibold">{t('priorityLabel')}</label>
        <Dropdown
          inputId="alert-priority"
          value={form.priority}
          onChange={(e) => setForm((f) => ({ ...f, priority: e.value as number }))}
          options={[{ label: t('high'), value: 3 }, { label: t('medium'), value: 2 }, { label: t('low'), value: 1 }]}
          className="w-full"
        />
      </Dialog>
    </div>
  );
}
