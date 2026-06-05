'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { DataBrowser } from '@/components/DataBrowser';
import {
  listBeneficiaries,
  deleteBeneficiary,
  updateBeneficiary,
  type BeneficiaryRow,
} from '@/lib/api/beneficiary';
import type { DataParams, DataPage, RowAction, BulkAction } from '@/components/DataBrowser/types';
import { BENEFICIARY_COLUMNS } from './_browser-schema';

function getCsrf(): string {
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'zn45_csrf') return decodeURIComponent(rest.join('='));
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

export function BeneficiaryListClient() {
  const t = useTranslations('dashboardPages');
  const router = useRouter();

  const fetchData = useCallback(
    async (params: DataParams): Promise<DataPage<BeneficiaryRow>> => {
      const sort = params.sort ? `${params.sort.field}:${params.sort.dir}` : undefined;
      const result = await listBeneficiaries({
        cursor: params.cursor,
        limit: params.limit,
        sort,
        search: params.search,
        status: params.filters.status as string | undefined,
        genderCt: params.filters.genderCt as string | undefined,
        officeId: params.filters.officeId as string | undefined,
      });
      return { rows: result.rows, nextCursor: result.nextCursor, total: result.total };
    },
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
    // Soft-nav to `[id]/edit` opens the edit form as an intercepted modal.
    { label: t('beneficiaries.actions.edit'), onClick: (row) => router.push(`/beneficiaries/${row.id}/edit`) },
    { label: t('beneficiaries.actions.delete'), danger: true, onClick: async (row) => { await deleteBeneficiary(row.id); } },
  ];

  // Selection bar: Edit (bulk-edit dialog, via `enableBulkEdit`) + Delete (with
  // confirmation). Matches the prototype's two-action selection bar.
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
  ];

  return (
    <DataBrowser<BeneficiaryRow>
      moduleId="beneficiaries"
      columns={BENEFICIARY_COLUMNS}
      fetchData={fetchData}
      onUpdate={onUpdate}
      onRowClick={(row) => router.push(`/beneficiaries/${row.id}`)}
      rowActions={rowActions}
      bulkActions={bulkActions}
      enableBulkEdit
      exportFilename="beneficiaries"
      viewModes={['table', 'card', 'kanban']}
      kanbanGroupBy="status"
      syncUrl
      emptyStateCta={{ label: t('beneficiaries.addBtn'), href: '/beneficiaries/new' }}
    />
  );
}
