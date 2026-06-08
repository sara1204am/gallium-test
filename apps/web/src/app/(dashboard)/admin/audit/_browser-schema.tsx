import type { BrowserColumn } from '@/components/DataBrowser/types';
import type { AuditLogRow } from '@/lib/api/logs';
import { formatDateTime } from '@/lib/format/datetime';

// Note: column `header` strings here are static keys consumed by DataBrowser.
// They are not user-visible JSX — they stay as English identifiers.
// The DataBrowser component itself is responsible for rendering them.
export const AUDIT_ACCESS_COLUMNS: BrowserColumn<AuditLogRow>[] = [
  {
    key: 'createdAt',
    header: 'Time',
    sortable: true,
    width: 180,
    render: (_v, row) => formatDateTime(row.createdAt),
  },
  {
    key: 'logType',
    header: 'Event',
    sortable: true,
    filterable: true,
    filterType: 'text',
    render: (_v, row) => (
      <code
        style={{
          fontFamily: 'monospace',
          fontSize: 12,
          background: 'var(--color-border)',
          padding: '1px 5px',
          borderRadius: 3,
        }}
      >
        {row.logType}
      </code>
    ),
  },
  {
    key: 'adminUserId',
    header: 'User ID',
    sortable: false,
    filterable: true,
    filterType: 'text',
    width: 220,
    render: (_v, row) => (
      <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{row.adminUserId}</span>
    ),
  },
  {
    key: 'resultCount',
    header: 'Results',
    sortable: true,
    width: 90,
    render: (_v, row) => row.resultCount,
  },
  {
    key: 'ipAddress',
    header: 'IP',
    width: 140,
    render: (_v, row) => (
      <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{row.ipAddress}</span>
    ),
  },
  {
    key: 'actions',
    header: '',
    width: 48,
    sortable: false,
    render: (_v, row) => (
      <button
        type="button"
        className="bug-reporter-audit-btn"
        data-audit-type={row.logType}
        data-audit-detail={JSON.stringify({
          adminUserId: row.adminUserId,
          resultCount: row.resultCount,
          ipAddress: row.ipAddress,
          createdAt: row.createdAt,
        })}
        style={{
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: 4,
          borderRadius: 4,
          color: 'var(--color-muted)',
        }}
        title="Report a bug from this audit entry"
        aria-label="Report bug"
      >
        <i className="pi pi-bug" style={{ fontSize: 14 }} />
      </button>
    ),
  },
];

export const AUDIT_FILTERS = [
  { key: 'logType', label: 'Event type', type: 'text' as const },
  { key: 'userId', label: 'User ID', type: 'text' as const },
  {
    key: 'from',
    label: 'From',
    type: 'date-range' as const,
  },
];
