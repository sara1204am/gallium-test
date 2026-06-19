'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'primereact/button';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { getScale, type ScaleOptionRow } from '@/lib/api/outcome';

export function ScaleDetailClient({ id }: { id: string }) {
  const t = useTranslations('outcomes.scales');
  const tCommon = useTranslations('outcomes.common');
  const router = useRouter();

  const { data: scale, isLoading, error } = useQuery({
    queryKey: ['admin', 'scales', id],
    queryFn: () => getScale(id),
  });

  if (isLoading) {
    return <p style={{ color: 'var(--color-muted)', fontSize: 13 }}>{tCommon('loading')}</p>;
  }

  if (error || !scale) {
    return (
      <p style={{ color: '#b91c1c', fontSize: 13 }}>
        {error instanceof Error ? error.message : tCommon('notFound')}
      </p>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
        <Button
          icon="pi pi-arrow-left"
          text
          size="small"
          aria-label={tCommon('back')}
          onClick={() => router.push('/admin/measurement-scales')}
        />
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>
            {scale.name}{' '}
            <span style={{ opacity: 0.5, fontSize: 15 }}>({scale.code})</span>
          </h1>
        </div>
      </div>

      <dl
        style={{
          fontSize: 13,
          display: 'grid',
          gridTemplateColumns: 'max-content 1fr',
          gap: '4px 16px',
          marginBottom: 28,
        }}
      >
        <dt style={{ color: 'var(--color-muted)' }}>{t('fields.kind')}</dt>
        <dd style={{ margin: 0 }}>{scale.kind}</dd>
      </dl>

      <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 600 }}>{t('options.title')}</h2>
      <DataTable
        value={scale.options}
        emptyMessage={t('options.empty')}
        size="small"
        sortField="sortOrder"
        sortOrder={1}
      >
        <Column field="sortOrder" header={t('options.columns.sortOrder')} style={{ width: 90 }} sortable />
        <Column field="code" header={t('options.columns.code')} style={{ width: 140 }} />
        <Column field="label" header={t('options.columns.label')} />
        <Column
          field="rank"
          header={t('options.columns.rank')}
          style={{ width: 90 }}
          body={(row: ScaleOptionRow) => (row.rank != null ? row.rank : '—')}
        />
        <Column
          field="isNA"
          header={t('options.columns.isNA')}
          style={{ width: 80 }}
          body={(row: ScaleOptionRow) =>
            row.isNA ? <Tag value="N/A" severity="warning" /> : null
          }
        />
      </DataTable>
    </div>
  );
}
