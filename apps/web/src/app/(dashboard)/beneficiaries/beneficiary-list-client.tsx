'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { DataBrowser } from '@/components/DataBrowser';
import { useConfirmAction } from '@/components/ConfirmActionDialog';
import { useToast } from '@/context/ToastContext';
import { FormModalShell } from '@/components/modal/FormModalShell';
import { BeneficiaryFormEngine } from '@/components/beneficiaries/BeneficiaryFormEngine';
import { BENEFICIARY_CREATE_EVENT } from './NewBeneficiaryButton';
import { makeFetchData } from '@/components/DataBrowser/createFetchData';
import {
  listBeneficiaries,
  deleteBeneficiary,
  updateBeneficiary,
  type BeneficiaryRow,
} from '@/lib/api/beneficiary';
import type {
  RowAction,
  BulkAction,
  SummaryConfig,
} from '@/components/DataBrowser/types';
import { buildBeneficiaryColumns } from './_browser-schema';
import { useBeneficiaryCatalogs } from '@/components/beneficiaries/useBeneficiaryCatalogs';

function getCsrf(): string {
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'ga10_csrf') return decodeURIComponent(rest.join('='));
  }
  return '';
}

async function bulkBeneficiaries(body: Record<string, unknown>): Promise<void> {
  const csrf = getCsrf();
  const res = await fetch('/api/beneficiaries/bulk', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('Bulk operation failed');
}

async function bulkPortalInvite(ids: string[]): Promise<{ sent: number; failed: number }> {
  const csrf = getCsrf();
  const res = await fetch('/api/admin/beneficiaries/bulk/portal-invitation', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
    body: JSON.stringify({ beneficiaryIds: ids }),
  });
  if (!res.ok) throw new Error('Bulk invitation failed');
  return res.json() as Promise<{ sent: number; failed: number }>;
}

export function BeneficiaryListClient() {
  const cat = useBeneficiaryCatalogs();
  const columns = useMemo(() => buildBeneficiaryColumns(cat), [cat]);
  const t = useTranslations('dashboardPages');
  const tPortal = useTranslations('beneficiaries.portalAccount');
  const router = useRouter();
  const confirm = useConfirmAction();
  const toast = useToast();
  const queryClient = useQueryClient();

  // Create / edit modals — opened programmatically (no route). The header
  // "Add" button (a sibling subtree) signals create via a window event.
  const [createOpen, setCreateOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);

  useEffect(() => {
    const onCreate = () => setCreateOpen(true);
    window.addEventListener(BENEFICIARY_CREATE_EVENT, onCreate);
    return () => window.removeEventListener(BENEFICIARY_CREATE_EVENT, onCreate);
  }, []);

  // Server-side list: sort, search, simple filters, and advanced FilterBuilder
  // groups (serialized to `filter`) are all resolved by the backend toolkit.
  const fetchData = useMemo(
    () => makeFetchData<BeneficiaryRow>((opts) => listBeneficiaries(opts as Parameters<typeof listBeneficiaries>[0])),
    [],
  );

  const onUpdate = useCallback(async (id: string, updates: Partial<BeneficiaryRow>) => {
    await updateBeneficiary(id, {
      status: updates.status as 'active' | 'inactive' | undefined,
      genderCt: updates.genderCt ?? undefined,
      gradeLevel: updates.gradeLevel ?? undefined,
      email: updates.email ?? undefined,
    });
  }, []);

  const rowActions: RowAction<BeneficiaryRow>[] = [
    // Opens the edit form as a state-driven modal (no route change).
    { label: t('beneficiaries.actions.edit'), onClick: (row) => setEditId(row.id) },
    {
      label: t('beneficiaries.actions.delete'),
      danger: true,
      onClick: async (row) => {
        // Per-row delete now confirms (REQ-10) — `'auto'` reauths online and
        // degrades to confirm-by-name offline. The modal owns loading/error;
        // it resolves true only after the delete succeeds.
        const ok = await confirm({
          action: async () => {
            await deleteBeneficiary(row.id);
          },
          entityName: [row.firstName, row.lastName].filter(Boolean).join(' '),
          title: 'dashboardPages.beneficiaries.delete.title',
          description: 'dashboardPages.beneficiaries.delete.description',
          consequences: 'confirmModal.consequences.irreversible',
          confirmLabel: 'dashboardPages.beneficiaries.delete.cta',
          confirmButtonProps: { icon: 'pi pi-trash' },
          confirmation: 'auto',
          severity: 'danger',
        });
        if (ok) {
          toast.success(t('beneficiaries.delete.success'));
          queryClient.invalidateQueries({ queryKey: ['beneficiaries', 'list'] });
        }
      },
    },
  ];

  // Selection bar: Edit (bulk-edit dialog, via `enableBulkEdit`) + Delete (with
  // confirmation) + Send portal invitations.
  const bulkActions: BulkAction[] = [
    {
      label: t('beneficiaries.actions.delete'),
      danger: true,
      icon: 'trash',
      confirm: {
        title: t('beneficiaries.deleteConfirm.title'),
        message: t('beneficiaries.deleteConfirm.message'),
        confirmLabel: t('beneficiaries.deleteConfirm.confirm'),
        cancelLabel: t('beneficiaries.deleteConfirm.cancel'),
      },
      onClick: async (ids) => { await bulkBeneficiaries({ type: 'delete', ids }); },
    },
    {
      label: tPortal('bulkInvite'),
      icon: 'mail',
      confirm: {
        title: tPortal('bulkInvite'),
        message: tPortal('bulkConfirm', { count: 0 }),
        confirmLabel: tPortal('sendInvitation'),
        cancelLabel: t('beneficiaries.deleteConfirm.cancel'),
      },
      onClick: async (ids) => {
        await bulkPortalInvite(ids);
      },
    },
  ];

  // Sticky summary row (toggled from the settings cog): totals over the loaded
  // rows — count of beneficiaries and how many are active.
  const summaryRow: SummaryConfig<BeneficiaryRow> = {
    columns: {
      firstName: (rows) => `Σ  ${t('beneficiaries.summary.total', { count: rows.length })}`,
      status: (rows) =>
        t('beneficiaries.summary.active', { count: rows.filter((r) => r.status === 'active').length }),
    },
  };

  // Wait for the catalogs before mounting the browser so the columns are built
  // once with resolved labels/options. DataBrowser snapshots `columns` at mount,
  // so building them after an async catalog load would leave catalog cells (gender
  // /grade) showing raw codes with empty edit selects.
  if (cat.isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center p-8" role="status" aria-live="polite">
        <span className="pi pi-spin pi-spinner" style={{ fontSize: 22, color: 'var(--g-muted)' }} aria-hidden="true" />
      </div>
    );
  }

  return (
    <>
      <DataBrowser<BeneficiaryRow>
        moduleId="beneficiaries"
        columns={columns}
        fetchData={fetchData}
        serverFilter
        serverExportEndpoint="/api/beneficiaries/export"
        onUpdate={onUpdate}
        onRowClick={(row) => router.push(`/beneficiaries/${row.id}`)}
        rowActions={rowActions}
        bulkActions={bulkActions}
        enableBulkEdit
        summaryRow={summaryRow}
        exportFilename="beneficiaries"
        viewModes={['table', 'card', 'kanban']}
        kanbanGroupBy="status"
        syncUrl
        emptyStateCta={{ label: t('beneficiaries.addBtn'), href: '/beneficiaries/new', onClick: () => setCreateOpen(true) }}
      />

      {/* Create beneficiary — programmatic modal (replaces @modal/(.)beneficiaries/new).
          The form body toasts + invalidates the list query itself; onDone just closes. */}
      <FormModalShell
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        titleKey="beneficiaries.modal.createTitle"
        size="lg"
        formId="beneficiary-form"
        submitLabelKey="beneficiaries.form.actions.create"
      >
        {({ onDone, onDirtyChange, onSavingChange, formId }) => (
          <BeneficiaryFormEngine
            mode="create"
            onDone={onDone}
            onDirtyChange={onDirtyChange}
            onSavingChange={onSavingChange}
            formId={formId}
          />
        )}
      </FormModalShell>

      {/* Edit beneficiary — programmatic modal (replaces @modal/(.)beneficiaries/[id]/edit). */}
      <FormModalShell
        visible={editId !== null}
        onClose={() => setEditId(null)}
        titleKey="beneficiaries.modal.editTitle"
        size="lg"
        formId="beneficiary-form"
        submitLabelKey="beneficiaries.form.actions.save"
      >
        {({ onDone, onDirtyChange, onSavingChange, formId }) =>
          editId !== null ? (
            <BeneficiaryFormEngine
              key={editId}
              mode="edit"
              id={editId}
              onDone={onDone}
              onDirtyChange={onDirtyChange}
              onSavingChange={onSavingChange}
              formId={formId}
            />
          ) : null
        }
      </FormModalShell>
    </>
  );
}
