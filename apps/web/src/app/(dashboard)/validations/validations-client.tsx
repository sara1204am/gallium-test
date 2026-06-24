'use client';

/**
 * ValidationsClient — global /validations queue.
 *
 * Fetches all pending-approval form assignments the current user can approve
 * via listPendingValidations(), renders them in a PrimeReact DataTable, and
 * exposes per-row Approve / Reject actions.
 *
 * Reject opens a small dialog that requires a non-empty reason string before
 * calling rejectFormAssignment(). Approve calls approveFormAssignment() directly.
 * Both actions refetch the list and show a toast on completion.
 */

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Button } from 'primereact/button';
import { InputTextarea } from 'primereact/inputtextarea';
import {
  listPendingValidations,
  approveFormAssignment,
  rejectFormAssignment,
  type PendingValidationRow,
} from '@/lib/api/beneficiary-detail';
import { useToast } from '@/context/ToastContext';
import { AppDialog } from '@/components/ui/AppDialog';

// ── Formatters ──────────────────────────────────────────────────────────────────

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
}

// ── RejectDialog ────────────────────────────────────────────────────────────────

interface RejectDialogProps {
  visible: boolean;
  busy: boolean;
  reason: string;
  onReasonChange: (v: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

function RejectDialog({ visible, busy, reason, onReasonChange, onConfirm, onCancel }: RejectDialogProps) {
  const t = useTranslations('validations');
  return (
    <AppDialog
      visible={visible}
      onHide={onCancel}
      header={
        <span>
          <i className="pi pi-times-circle" style={{ marginRight: 8 }} />
          {t('rejectDialog.title')}
        </span>
      }
      style={{ width: 460, maxWidth: '95vw' }}
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button
            label={t('rejectDialog.cancel')}
            icon="pi pi-times"
            severity="secondary"
            size="small"
            onClick={onCancel}
            disabled={busy}
          />
          <Button
            label={t('rejectDialog.confirm')}
            icon="pi pi-check"
            severity="danger"
            size="small"
            onClick={onConfirm}
            disabled={busy || reason.trim().length === 0}
            loading={busy}
          />
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <label htmlFor="reject-reason" style={{ fontSize: 13, color: 'var(--color-fg)' }}>
          {t('rejectDialog.reasonLabel')}
        </label>
        <InputTextarea
          id="reject-reason"
          value={reason}
          onChange={(e) => onReasonChange(e.target.value)}
          rows={4}
          autoResize
          style={{ width: '100%', fontSize: 13, resize: 'vertical' }}
          placeholder={t('rejectDialog.reasonPlaceholder')}
          disabled={busy}
        />
        {reason.trim().length === 0 && (
          <span style={{ fontSize: 12, color: 'var(--color-danger, #dc2626)' }}>
            {t('rejectDialog.reasonRequired')}
          </span>
        )}
      </div>
    </AppDialog>
  );
}

// ── Component ───────────────────────────────────────────────────────────────────

export function ValidationsClient() {
  const t = useTranslations('validations');
  const toast = useToast();

  // Reject dialog state
  const [rejectTarget, setRejectTarget] = useState<PendingValidationRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectBusy, setRejectBusy] = useState(false);

  // Approve busy state — track by assignmentId so multiple rows don't all spin
  const [approvingId, setApprovingId] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery<PendingValidationRow[]>({
    queryKey: ['pending-validations'],
    queryFn: async () => {
      const result = await listPendingValidations();
      return result.rows;
    },
    staleTime: 30_000,
    // Refetch every time the page is visited so a freshly-submitted form
    // appears without a hard reload — fixes Finding 3.
    refetchOnMount: 'always',
  });

  const rows: PendingValidationRow[] = data ?? [];

  // ── Approve ───────────────────────────────────────────────────────────────────

  async function handleApprove(row: PendingValidationRow) {
    setApprovingId(row.assignmentId);
    try {
      await approveFormAssignment(row.beneficiary.id, row.assignmentId);
      toast.success(t('toast.approved'));
      void refetch();
    } catch {
      toast.error(t('toast.approveFailed'));
    } finally {
      setApprovingId(null);
    }
  }

  // ── Reject ────────────────────────────────────────────────────────────────────

  function openRejectDialog(row: PendingValidationRow) {
    setRejectTarget(row);
    setRejectReason('');
  }

  function closeRejectDialog() {
    setRejectTarget(null);
    setRejectReason('');
    setRejectBusy(false);
  }

  async function handleRejectConfirm() {
    if (!rejectTarget || rejectReason.trim().length === 0) return;
    setRejectBusy(true);
    try {
      await rejectFormAssignment(rejectTarget.beneficiary.id, rejectTarget.assignmentId, rejectReason.trim());
      toast.success(t('toast.rejected'));
      closeRejectDialog();
      void refetch();
    } catch {
      toast.error(t('toast.rejectFailed'));
      setRejectBusy(false);
    }
  }

  // ── Column body templates ─────────────────────────────────────────────────────

  const beneficiaryBody = (row: PendingValidationRow) => {
    const fullName = [row.beneficiary.firstName, row.beneficiary.lastName].filter(Boolean).join(' ');
    const label = row.beneficiary.caseCode ? `[${row.beneficiary.caseCode}] ${fullName}` : fullName || '—';
    return (
      <Link
        href={`/beneficiaries/${row.beneficiary.id}?tab=forms`}
        style={{ color: 'var(--color-primary, #2563eb)', textDecoration: 'none', fontWeight: 500 }}
      >
        {label}
      </Link>
    );
  };

  const submittedAtBody = (row: PendingValidationRow) => formatDate(row.submittedAt);

  const submittedByBody = (row: PendingValidationRow) => row.submittedBy ?? '—';

  const actionsBody = (row: PendingValidationRow) => (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      <Button
        label={t('action.approve')}
        icon="pi pi-check"
        severity="success"
        size="small"
        loading={approvingId === row.assignmentId}
        disabled={approvingId !== null || rejectBusy}
        onClick={() => void handleApprove(row)}
      />
      <Button
        label={t('action.reject')}
        icon="pi pi-times"
        severity="danger"
        size="small"
        outlined
        disabled={approvingId !== null || rejectBusy}
        onClick={() => openRejectDialog(row)}
      />
    </div>
  );

  // ── Render ────────────────────────────────────────────────────────────────────

  if (isError) {
    return (
      <div style={{ padding: 24, color: 'var(--color-danger, #dc2626)', fontSize: 13 }}>
        {t('loadError')}
      </div>
    );
  }

  return (
    <>
      {/* Bound the height so `scrollHeight="flex"` scrolls ONLY the table body
          and keeps the header + paginator (footer) pinned, instead of the whole
          page scrolling. Mirrors the library ResourceTable pattern. The page
          shell (`page.tsx` body) already provides the flex:1/min-height:0 box. */}
      <div
        className="val-dt"
        style={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', flexDirection: 'column' }}
      >
        <style>{`
          .val-dt .p-datatable { display: flex; flex-direction: column; flex: 1; min-height: 0; }
          .val-dt .p-datatable-wrapper { flex: 1; min-height: 0; overflow: auto; }
          /* Sticky header — opaque bg so scrolling rows don't bleed through. */
          .val-dt .p-datatable-thead > tr > th { background: var(--color-surface, #fff); }
          /* Pin the paginator (footer) below the scroll region. */
          .val-dt .p-paginator { flex-shrink: 0; border-top: 1px solid var(--color-border); }
        `}</style>
        <DataTable
          value={rows}
          loading={isLoading}
          scrollable
          scrollHeight="flex"
          sortField="submittedAt"
          sortOrder={-1}
          paginator
          rows={25}
          rowsPerPageOptions={[10, 25, 50]}
          removableSort
          emptyMessage={
            <div style={S.empty}>
              <i className="pi pi-check-square" style={{ fontSize: 32, color: 'var(--color-muted)', marginBottom: 8 }} />
              <p style={{ margin: 0, fontSize: 14, color: 'var(--color-muted)' }}>{t('empty')}</p>
            </div>
          }
          style={{ fontSize: 13 }}
          size="small"
          stripedRows
        >
          <Column
            field="beneficiary.lastName"
            header={t('col.beneficiary')}
            body={beneficiaryBody}
            sortable
            style={{ minWidth: 200 }}
          />
          <Column
            field="formName"
            header={t('col.form')}
            sortable
            style={{ minWidth: 200 }}
          />
          <Column
            field="submittedAt"
            header={t('col.submittedAt')}
            body={submittedAtBody}
            sortable
            style={{ minWidth: 160 }}
          />
          <Column
            field="submittedBy"
            header={t('col.submittedBy')}
            body={submittedByBody}
            sortable
            style={{ minWidth: 160 }}
          />
          <Column
            header={t('col.actions')}
            body={actionsBody}
            style={{ minWidth: 200 }}
          />
        </DataTable>
      </div>

      <RejectDialog
        visible={rejectTarget !== null}
        busy={rejectBusy}
        reason={rejectReason}
        onReasonChange={setRejectReason}
        onConfirm={() => void handleRejectConfirm()}
        onCancel={closeRejectDialog}
      />
    </>
  );
}

// ── Styles ──────────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  empty: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '40px 0',
  },
};
