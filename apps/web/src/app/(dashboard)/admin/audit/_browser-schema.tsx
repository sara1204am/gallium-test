import type { BrowserColumn } from '@/components/DataBrowser/types';
import { textCol, numberCol, dateCol, catalogCol } from '@/components/DataBrowser/columns';
import type { AuditLogRow } from '@/lib/api/logs';
import { formatDateTime } from '@/lib/format/datetime';

// Audit access log is read-only/append-only — every column declares sort + a
// typed filter via the shared column helpers, and NONE are editable. Filters and
// sort are resolved server-side (see system-log.repository SORT/FILTER configs).
// Column `header` strings are static English keys consumed by DataBrowser — they
// are not user-visible JSX, so they stay as identifiers (see module AGENTS.md).

// Known audit log-type codes (drives the select filter + label resolution).
const LOG_TYPE_OPTIONS = [
  { label: 'Search', value: 'search' },
  { label: 'Export', value: 'export' },
  { label: 'View', value: 'view' },
];
const LOG_TYPE_LABELS = new Map(LOG_TYPE_OPTIONS.map((o) => [o.value, o.label]));

export const AUDIT_ACCESS_COLUMNS: BrowserColumn<AuditLogRow>[] = [
  dateCol<AuditLogRow>('createdAt', 'Time', {
    width: 180,
    // Audit entries show date + time (not just the date).
    render: (_v, row) => formatDateTime(row.createdAt),
    exportValue: (row) => formatDateTime(row.createdAt),
  }),
  catalogCol<AuditLogRow>(
    'logType',
    'Event',
    {
      options: LOG_TYPE_OPTIONS,
      labelOf: (v) => LOG_TYPE_LABELS.get(String(v ?? '')) ?? String(v ?? ''),
    },
    {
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
      exportValue: (row) => row.logType,
    },
  ),
  textCol<AuditLogRow>('adminUserId', 'User ID', {
    width: 220,
    render: (_v, row) => (
      <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{row.adminUserId}</span>
    ),
    exportValue: (row) => row.adminUserId,
  }),
  numberCol<AuditLogRow>('resultCount', 'Results', {
    width: 90,
    render: (_v, row) => row.resultCount,
  }),
  textCol<AuditLogRow>('ipAddress', 'IP', {
    width: 140,
    render: (_v, row) => (
      <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{row.ipAddress}</span>
    ),
    exportValue: (row) => row.ipAddress,
  }),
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
  { key: 'logType', label: 'Event type', type: 'select' as const, options: LOG_TYPE_OPTIONS },
  { key: 'userId', label: 'User ID', type: 'text' as const },
  {
    key: 'from',
    label: 'From',
    type: 'date-range' as const,
  },
];
