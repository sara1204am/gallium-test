'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { Calendar } from 'primereact/calendar';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { EmptyState } from '@/components/EmptyState';
import {
  type AssignableForm,
  type FormAssignment,
  assignForm,
  completeAssignment,
  listBeneficiaryForms,
  mintAssignmentToken,
  unassignAssignment,
} from '@/lib/api/beneficiary-detail';
import { FormFillModal } from './FormFillModal';

const STATUS_STYLE: Record<string, string> = {
  completed: 'bg-emerald-100 text-emerald-700',
  in_progress: 'bg-sky-100 text-sky-700',
};

// Custom forms assigned to this beneficiary (D3). Everything happens in place:
// assigning opens a modal; Open mints a 7-day token, plus inline mark-complete
// and unassign — no navigation away from the detail page.
export function FormsTab({ beneficiaryId }: { beneficiaryId: string }) {
  const t = useTranslations('beneficiaries.forms');
  const toast = useToast();
  const [items, setItems] = useState<FormAssignment[] | null>(null);
  const [assignable, setAssignable] = useState<AssignableForm[]>([]);
  const [assigning, setAssigning] = useState(false);
  const [selectedForm, setSelectedForm] = useState<string | null>(null);
  const [dueAt, setDueAt] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmUnassign, setConfirmUnassign] = useState<FormAssignment | null>(null);
  const [fillTarget, setFillTarget] = useState<FormAssignment | null>(null);

  const load = useCallback(() => {
    listBeneficiaryForms(beneficiaryId)
      .then((d) => { setItems(d.items); setAssignable(d.assignable); })
      .catch(() => setItems([]));
  }, [beneficiaryId]);
  useEffect(() => { load(); }, [load]);

  const doAssign = async () => {
    if (!selectedForm) return;
    setBusy(true);
    try {
      await assignForm(beneficiaryId, { formDefinitionId: selectedForm, dueAt: dueAt ? dueAt.toISOString() : null });
      setAssigning(false);
      setSelectedForm(null);
      setDueAt(null);
      toast.success(t('assigned'));
      load();
    } catch {
      toast.error(t('assignFailed'));
    } finally {
      setBusy(false);
    }
  };

  const doComplete = async (a: FormAssignment) => {
    try { await completeAssignment(beneficiaryId, a.id); toast.success(t('completed')); load(); }
    catch { toast.error(t('actionFailed')); }
  };

  const doUnassign = async () => {
    if (!confirmUnassign) return;
    try { await unassignAssignment(beneficiaryId, confirmUnassign.id); toast.success(t('unassigned')); load(); }
    catch { toast.error(t('actionFailed')); }
    finally { setConfirmUnassign(null); }
  };

  // Secondary action: the beneficiary-facing public link (anonymous fill page).
  const doOpenPublic = async (a: FormAssignment) => {
    try {
      const { url } = await mintAssignmentToken(beneficiaryId, a.id);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch { toast.error(t('openFailed')); }
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3.5">
        <div>
          <h2 className="m-0 text-[17px] font-bold">{t('title')}</h2>
          <p className="m-0 mt-1 text-[13.5px] text-[var(--color-muted)]">{t('desc')}</p>
        </div>
        <Button label={t('assign')} icon="pi pi-plus" onClick={() => setAssigning(true)} />
      </div>

      {items === null ? (
        <p className="text-sm text-[var(--color-muted)]">{t('loading')}</p>
      ) : items.length === 0 ? (
        <EmptyState
          icon="pi pi-clipboard"
          title={t('emptyTitle')}
          description={t('emptyBody')}
          action={<Button label={t('assign')} icon="pi pi-plus" outlined onClick={() => setAssigning(true)} />}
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
              <div className="flex shrink-0 items-center gap-1">
                <Button text rounded size="small" icon="pi pi-pencil" title={t('fill')} aria-label={t('fill')} onClick={() => setFillTarget(f)} />
                <Button text rounded size="small" icon="pi pi-external-link" title={t('openPublic')} aria-label={t('openPublic')} onClick={() => doOpenPublic(f)} />
                {f.status !== 'completed' && (
                  <Button text rounded size="small" icon="pi pi-check" title={t('complete')} aria-label={t('complete')} onClick={() => doComplete(f)} />
                )}
                <Button text rounded size="small" severity="danger" icon="pi pi-trash" title={t('unassign')} aria-label={t('unassign')} onClick={() => setConfirmUnassign(f)} />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Assign modal — static footer, scrollable content. */}
      <Dialog
        visible={assigning}
        onHide={() => setAssigning(false)}
        header={t('assignTitle')}
        style={{ width: '32rem' }}
        breakpoints={{ '640px': '95vw' }}
        footer={
          <div className="flex justify-end gap-2">
            <Button label={t('cancel')} severity="secondary" outlined onClick={() => setAssigning(false)} disabled={busy} />
            <Button label={t('assign')} icon="pi pi-plus" loading={busy} disabled={!selectedForm} onClick={doAssign} />
          </div>
        }
      >
        <p className="mb-3 text-sm text-[var(--color-muted)]">{t('assignHint')}</p>
        <label className="mb-1.5 block text-[13px] font-semibold">{t('selectForm')}</label>
        <Dropdown
          value={selectedForm}
          options={assignable}
          optionLabel="name"
          optionValue="id"
          onChange={(e) => setSelectedForm(e.value as string)}
          placeholder={t('selectFormPlaceholder')}
          filter
          emptyMessage={t('noPublished')}
          className="mb-4 w-full"
        />
        <label className="mb-1.5 block text-[13px] font-semibold">{t('dueDate')}</label>
        <Calendar value={dueAt} onChange={(e) => setDueAt((e.value as Date) ?? null)} showIcon dateFormat="yy-mm-dd" className="w-full" />
      </Dialog>

      {/* Unassign confirm — static footer. */}
      <Dialog
        visible={!!confirmUnassign}
        onHide={() => setConfirmUnassign(null)}
        header={t('unassignTitle')}
        style={{ width: '28rem' }}
        breakpoints={{ '640px': '95vw' }}
        footer={
          <div className="flex justify-end gap-2">
            <Button label={t('cancel')} severity="secondary" outlined onClick={() => setConfirmUnassign(null)} />
            <Button label={t('unassign')} severity="danger" icon="pi pi-trash" onClick={doUnassign} />
          </div>
        }
      >
        <p className="m-0 text-sm text-[var(--color-muted)]">
          {confirmUnassign ? t('unassignBody', { form: confirmUnassign.formName }) : ''}
        </p>
      </Dialog>

      {fillTarget && (
        <FormFillModal
          beneficiaryId={beneficiaryId}
          assignmentId={fillTarget.id}
          formDefinitionId={fillTarget.formDefinitionId}
          formName={fillTarget.formName}
          onClose={() => setFillTarget(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}
