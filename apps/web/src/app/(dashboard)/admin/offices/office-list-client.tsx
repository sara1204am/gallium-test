'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { DataBrowser } from '@/components/DataBrowser';
import { listOffices, updateOffice, deleteOffice, type OfficeRow } from '@/lib/api/office';
import type { DataParams, DataPage, RowAction } from '@/components/DataBrowser/types';
import { OFFICE_COLUMNS } from './_browser-schema';

export function OfficeListClient() {
  const router = useRouter();
  const t = useTranslations('dashboardPages');

  const fetchData = useCallback(async (params: DataParams): Promise<DataPage<OfficeRow>> => {
    const result = await listOffices({
      cursor: params.cursor,
      limit: params.limit,
      search: params.search,
    });
    return { rows: result.rows, nextCursor: result.nextCursor, total: result.total };
  }, []);

  const onUpdate = useCallback(async (id: string, updates: Partial<OfficeRow>) => {
    const statusRaw = updates.status;
    const status =
      statusRaw !== undefined
        ? statusRaw === true || (statusRaw as unknown as string) === 'true'
        : undefined;
    await updateOffice(id, {
      name: updates.name ?? undefined,
      ...(status !== undefined && { status }),
    });
  }, []);

  const rowActions: RowAction<OfficeRow>[] = [
    // Soft-nav to `[id]/edit` opens the edit form as an intercepted modal.
    { label: t('offices.actions.edit'), onClick: (row) => router.push(`/admin/offices/${row.id}/edit`) },
    {
      label: t('offices.actions.delete'),
      danger: true,
      onClick: async (row) => {
        await deleteOffice(row.id);
      },
    },
  ];

  return (
    <DataBrowser<OfficeRow>
      moduleId="offices"
      columns={OFFICE_COLUMNS}
      fetchData={fetchData}
      onUpdate={onUpdate}
      onRowClick={(row) => router.push(`/admin/offices/${row.id}`)}
      rowActions={rowActions}
      exportFilename="offices"
      viewModes={['table', 'card']}
      syncUrl
      emptyStateCta={{ label: t('offices.addBtn'), href: '/admin/offices/new' }}
    />
  );
}
