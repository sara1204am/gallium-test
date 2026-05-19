import type { BrowserColumn } from '@/components/DataBrowser/types';
import type { AdminUserRow } from '@/lib/api/admin-user';
import { formatDate } from '@/lib/format/datetime';

function StatusBadge({ status }: { status: string | null }) {
  const active = status === 'active';
  return (
    <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 12, fontSize: 12, fontWeight: 500, background: active ? '#dcfce7' : '#fef3c7', color: active ? '#166534' : '#92400e' }}>
      {status ?? '—'}
    </span>
  );
}

export const ADMIN_USER_COLUMNS: BrowserColumn<AdminUserRow>[] = [
  {
    key: 'firstName',
    header: 'Name',
    sortable: true,
    render: (_v, row) => [row.firstName, row.lastName].filter(Boolean).join(' ') || '—',
  },
  {
    key: 'email',
    header: 'Email',
    sortable: true,
    editable: true,
    editType: 'text',
    render: (_v, row) => row.email ?? '—',
  },
  {
    key: 'username',
    header: 'Username',
    render: (_v, row) => row.username ?? '—',
  },
  {
    key: 'roles',
    header: 'Roles',
    render: (_v, row) =>
      row.roles.length === 0 ? (
        <span style={{ color: 'var(--color-muted)', fontSize: 12 }}>—</span>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {(row.roles as { id: string; name: string }[]).map((r) => (
            <span key={r.id} style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 12, fontWeight: 500, background: '#dbeafe', color: '#1e40af' }}>
              {r.name}
            </span>
          ))}
        </div>
      ),
  },
  {
    key: 'offices',
    header: 'Offices',
    render: (_v, row) =>
      row.offices.length === 0 ? (
        <span style={{ color: 'var(--color-muted)', fontSize: 12 }}>—</span>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {(row.offices as { id: string; code: string }[]).map((o) => (
            <span key={o.id} style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 12, fontWeight: 500, background: '#f1f5f9', color: '#475569' }}>
              {o.code}
            </span>
          ))}
        </div>
      ),
  },
  {
    key: 'status',
    header: 'Status',
    sortable: true,
    filterable: true,
    filterType: 'select',
    filterOptions: [
      { label: 'Active', value: 'active' },
      { label: 'Inactive', value: 'inactive' },
    ],
    editable: true,
    editType: 'select',
    editOptions: [
      { label: 'Active', value: 'active' },
      { label: 'Inactive', value: 'inactive' },
    ],
    render: (_v, row) => <StatusBadge status={row.status} />,
  },
  {
    key: 'createdAt',
    header: 'Joined',
    sortable: true,
    render: (_v, row) => formatDate(row.createdAt),
  },
];
