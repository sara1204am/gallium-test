'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { listScales, type ScaleRow } from '@/lib/api/outcome';

export function ScalesListClient() {
  const t = useTranslations('outcomes.scales');
  const router = useRouter();

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'scales'],
    queryFn: () => listScales(),
  });

  const rows = data?.rows ?? [];

  return (
    <DataTable
      value={rows}
      loading={isLoading}
      emptyMessage={t('empty')}
      size="small"
      onRowClick={(e) => router.push(`/admin/measurement-scales/${(e.data as ScaleRow).id}`)}
      rowHover
      style={{ cursor: 'pointer' }}
    >
      <Column field="code" header={t('columns.code')} style={{ width: 180 }} />
      <Column field="name" header={t('columns.name')} />
      <Column field="kind" header={t('columns.kind')} style={{ width: 160 }} />
    </DataTable>
  );
}
