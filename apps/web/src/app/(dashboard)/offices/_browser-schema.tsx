import type { BrowserColumn } from '@/components/DataBrowser/types';
import type { OfficeRow } from '@/lib/api/office';

function StatusBadge({ status }: { status: boolean | null }) {
  const active = status === true;
  return (
    <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 12, fontSize: 12, fontWeight: 500, background: active ? '#dcfce7' : '#f3f4f6', color: active ? '#166534' : '#6b7280' }}>
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

export const OFFICE_COLUMNS: BrowserColumn<OfficeRow>[] = [
  {
    key: 'name',
    header: 'Name',
    sortable: true,
    editable: true,
    editType: 'text',
    render: (_v, row) => row.name ?? '—',
  },
  {
    key: 'code',
    header: 'Code',
    sortable: true,
    render: (_v, row) => <code style={{ fontFamily: 'monospace', fontSize: 12 }}>{row.code}</code>,
  },
  {
    key: 'typeId',
    header: 'Type',
    render: (_v, row) => row.typeId ?? '—',
  },
  {
    key: 'countryCt',
    header: 'Country',
    filterable: true,
    filterType: 'text',
    render: (_v, row) => row.countryCt ?? '—',
  },
  {
    key: 'cityCt',
    header: 'City',
    render: (_v, row) => row.cityCt ?? '—',
  },
  {
    key: 'status',
    header: 'Status',
    editable: true,
    editType: 'select',
    editOptions: [
      { label: 'Active', value: 'true' },
      { label: 'Inactive', value: 'false' },
    ],
    render: (_v, row) => <StatusBadge status={row.status} />,
  },
  {
    key: 'phone',
    header: 'Phone',
    render: (_v, row) => row.phone ?? '—',
  },
  {
    key: 'createdAt',
    header: 'Created',
    sortable: true,
    render: (_v, row) => (row.createdAt ? new Date(row.createdAt).toLocaleDateString() : '—'),
  },
];
