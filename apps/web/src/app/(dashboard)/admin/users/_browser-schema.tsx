import type { BrowserColumn } from '@/components/DataBrowser/types';
import { textCol, dateCol, catalogCol, booleanCol } from '@/components/DataBrowser/columns';
import type { AdminUserRow } from '@/lib/api/admin-user';

const STATUS_OPTIONS = [
  { label: 'Active', value: 'active' },
  { label: 'Inactive', value: 'inactive' },
];

function StatusBadge({ status }: { status: string | null }) {
  const active = status === 'active';
  return (
    <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 12, fontSize: 12, fontWeight: 500, background: active ? '#dcfce7' : '#fef3c7', color: active ? '#166534' : '#92400e' }}>
      {status ?? '—'}
    </span>
  );
}

/**
 * Admin-user list columns. Every column declares sort + a typed filter via the
 * shared column helpers; sort/filter are resolved server-side (see the
 * repository's USER_SORT_FIELDS / USER_FILTER_FIELDS configs). The many-to-many
 * `roles`/`offices` relations are display-only (not sortable/filterable).
 */
export const ADMIN_USER_COLUMNS: BrowserColumn<AdminUserRow>[] = [
  textCol<AdminUserRow>('firstName', 'Name', {
    render: (_v, row) => [row.firstName, row.lastName].filter(Boolean).join(' ') || '—',
    exportValue: (row) => [row.firstName, row.lastName].filter(Boolean).join(' '),
  }),
  textCol<AdminUserRow>('email', 'Email', {
    editable: true,
    editType: 'text',
    render: (_v, row) => row.email ?? '—',
    exportValue: (row) => row.email ?? '',
  }),
  textCol<AdminUserRow>('username', 'Username', {
    render: (_v, row) => row.username ?? '—',
    exportValue: (row) => row.username ?? '',
  }),
  {
    key: 'roles',
    header: 'Roles',
    sortable: false,
    exportValue: (row) => row.roles.map((r) => r.name).join(', '),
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
    sortable: false,
    exportValue: (row) => row.offices.map((o) => o.code).join(', '),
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
  catalogCol<AdminUserRow>(
    'status',
    'Status',
    {
      options: STATUS_OPTIONS,
      labelOf: (v) => (v === 'active' ? 'Active' : 'Inactive'),
      editable: true,
    },
    {
      render: (_v, row) => <StatusBadge status={row.status} />,
      exportValue: (row) => (row.status === 'active' ? 'Active' : 'Inactive'),
    },
  ),
  booleanCol<AdminUserRow>('emailVerified', 'Verified', { trueLabel: 'Yes', falseLabel: 'No' }),
  dateCol<AdminUserRow>('createdAt', 'Joined'),
];
