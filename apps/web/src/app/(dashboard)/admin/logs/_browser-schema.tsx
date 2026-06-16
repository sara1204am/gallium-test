import type { BrowserColumn } from '@/components/DataBrowser/types';
import type { SystemLogRow, AuditLogRow, AppLogRow } from '@/lib/api/logs';
import type { EntityLogRow, SessionRow } from '@/lib/api/admin-logs';
import { formatDateTime, formatTime } from '@/lib/format/datetime';

const LEVEL_COLORS: Record<string, { bg: string; color: string }> = {
  error: { bg: '#fee2e2', color: '#991b1b' },
  warn: { bg: '#fef3c7', color: '#92400e' },
  info: { bg: '#dbeafe', color: '#1e40af' },
  debug: { bg: '#f1f5f9', color: '#475569' },
};

function LevelBadge({ level }: { level: string | null }) {
  const s = LEVEL_COLORS[level ?? 'info'] ?? { bg: '#dbeafe', color: '#1e40af' };
  return (
    <span style={{ display: 'inline-block', padding: '1px 6px', borderRadius: 8, fontSize: 11, fontWeight: 500, background: s.bg, color: s.color }}>
      {level ?? 'info'}
    </span>
  );
}

function HttpStatusBadge({ code }: { code: number | null }) {
  const bg = code && code >= 400 ? '#fee2e2' : code && code >= 300 ? '#fef3c7' : '#d1fae5';
  const color = code && code >= 400 ? '#991b1b' : code && code >= 300 ? '#92400e' : '#065f46';
  return (
    <span style={{ display: 'inline-block', padding: '1px 6px', borderRadius: 8, fontSize: 11, fontWeight: 500, background: bg, color }}>
      {code ?? '—'}
    </span>
  );
}

export const SYSTEM_LOG_COLUMNS: BrowserColumn<SystemLogRow>[] = [
  {
    key: 'createdAt',
    header: 'Time',
    sortable: true,
    render: (_v, row) => formatTime(row.createdAt),
  },
  {
    key: 'method',
    header: 'Method',
    render: (_v, row) =>
      row.method ? <code style={{ fontFamily: 'monospace', fontSize: 11 }}>{row.method}</code> : '—',
  },
  {
    key: 'endpoint',
    header: 'Endpoint',
    filterable: true,
    filterType: 'text',
    render: (_v, row) => row.endpoint ?? '—',
  },
  {
    key: 'statusCode',
    header: 'Status',
    filterable: true,
    filterType: 'text',
    render: (_v, row) => <HttpStatusBadge code={row.statusCode} />,
  },
  {
    key: 'responseTime',
    header: 'ms',
    render: (_v, row) => row.responseTime ?? '—',
  },
  {
    key: 'userId',
    header: 'User',
    render: (_v, row) => (row.userId ? `${row.userId.slice(0, 8)}…` : '—'),
  },
  {
    key: 'ipAddress',
    header: 'IP',
    render: (_v, row) => row.ipAddress ?? '—',
  },
];

export const AUDIT_LOG_COLUMNS: BrowserColumn<AuditLogRow>[] = [
  {
    key: 'createdAt',
    header: 'Time',
    sortable: true,
    render: (_v, row) => formatDateTime(row.createdAt),
  },
  {
    key: 'logType',
    header: 'Log type',
    filterable: true,
    filterType: 'text',
    render: (_v, row) => <code style={{ fontFamily: 'monospace', fontSize: 11 }}>{row.logType}</code>,
  },
  {
    key: 'resultCount',
    header: 'Results',
  },
  {
    key: 'adminUserId',
    header: 'Admin user',
    render: (_v, row) => `${row.adminUserId.slice(0, 8)}…`,
  },
  {
    key: 'ipAddress',
    header: 'IP',
  },
];

export const ENTITY_LOG_COLUMNS: BrowserColumn<EntityLogRow>[] = [
  {
    key: 'createdAt',
    header: 'Time',
    sortable: true,
    render: (_v, row) => formatDateTime(row.createdAt),
  },
  {
    key: 'model',
    header: 'Model',
    filterable: true,
    filterType: 'text',
    render: (_v, row) => <code style={{ fontFamily: 'monospace', fontSize: 11 }}>{row.model}</code>,
  },
  {
    key: 'operation',
    header: 'Op',
    filterable: true,
    filterType: 'select',
    filterOptions: [
      { label: 'Create', value: 'create' },
      { label: 'Update', value: 'update' },
      { label: 'Delete', value: 'delete' },
    ],
    render: (_v, row) => row.operation,
  },
  {
    key: 'entityId',
    header: 'Entity ID',
    filterable: true,
    filterType: 'text',
    render: (_v, row) => <span style={{ fontFamily: 'monospace', fontSize: 11 }}>{row.entityId.slice(0, 12)}…</span>,
  },
  {
    key: 'userId',
    header: 'User',
    render: (_v, row) => (row.userId ? `${row.userId.slice(0, 8)}…` : '—'),
  },
];

export const APP_LOG_COLUMNS: BrowserColumn<AppLogRow>[] = [
  {
    key: 'createdAt',
    header: 'Time',
    sortable: true,
    render: (_v, row) => formatDateTime(row.createdAt),
  },
  {
    key: 'level',
    header: 'Level',
    filterable: true,
    filterType: 'select',
    filterOptions: [
      { label: 'Error', value: 'error' },
      { label: 'Warn', value: 'warn' },
      { label: 'Info', value: 'info' },
      { label: 'Debug', value: 'debug' },
    ],
    render: (_v, row) => <LevelBadge level={row.level} />,
  },
  {
    key: 'module',
    header: 'Module',
    filterable: true,
    filterType: 'text',
    render: (_v, row) => <code style={{ fontFamily: 'monospace', fontSize: 11 }}>{row.module}</code>,
  },
  {
    key: 'actionType',
    header: 'Action',
  },
  {
    key: 'userId',
    header: 'User',
    render: (_v, row) => (row.userId ? `${row.userId.slice(0, 8)}…` : '—'),
  },
];

// AUTH-005 — Active sessions browser. Kind, principal, agent/ip (truncated
// so the security-paste is not over-shared in the table view), timestamps.
function shortId(value: string | null | undefined, head = 8, tail = 4): string {
  if (!value) return '—';
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

function principalLabel(row: SessionRow): string {
  if (row.user) {
    return row.user.email ?? row.user.username ?? shortId(row.user.id);
  }
  if (row.beneficiary) {
    return row.beneficiary.email ?? row.beneficiary.username ?? shortId(row.beneficiary.id);
  }
  return '—';
}

export const SESSION_LOG_COLUMNS: BrowserColumn<SessionRow>[] = [
  {
    key: 'kind',
    header: 'Kind',
    filterable: true,
    filterType: 'select',
    filterOptions: [
      { label: 'Staff', value: 'STAFF' },
      { label: 'Portal', value: 'PORTAL' },
    ],
    render: (_v, row) => (
      <span
        style={{
          display: 'inline-block',
          padding: '1px 6px',
          borderRadius: 8,
          fontSize: 11,
          fontWeight: 500,
          background: row.kind === 'STAFF' ? '#dbeafe' : '#fef3c7',
          color: row.kind === 'STAFF' ? '#1e40af' : '#92400e',
        }}
      >
        {row.kind}
      </span>
    ),
  },
  {
    key: 'userId',
    header: 'Principal',
    filterable: true,
    filterType: 'text',
    render: (_v, row) => principalLabel(row),
  },
  {
    key: 'familyId',
    header: 'Family ID',
    render: (_v, row) => (
      <code style={{ fontFamily: 'monospace', fontSize: 11 }}>{shortId(row.familyId, 10, 6)}</code>
    ),
  },
  {
    key: 'userAgent',
    header: 'User agent',
    render: (_v, row) => {
      if (!row.userAgent) return '—';
      const trimmed = row.userAgent.length > 56 ? `${row.userAgent.slice(0, 56)}…` : row.userAgent;
      return <span title={row.userAgent} style={{ fontSize: 11 }}>{trimmed}</span>;
    },
  },
  {
    key: 'ipHash',
    header: 'IP hash',
    render: (_v, row) => (row.ipHash ? <code style={{ fontFamily: 'monospace', fontSize: 11 }}>{shortId(row.ipHash, 10, 4)}</code> : '—'),
  },
  {
    key: 'createdAt',
    header: 'Created',
    sortable: true,
    render: (_v, row) => formatDateTime(row.createdAt),
  },
  {
    key: 'lastSeenAt',
    header: 'Last seen',
    sortable: true,
    render: (_v, row) => formatTime(row.lastSeenAt),
  },
  {
    key: 'expiresAt',
    header: 'Expires',
    render: (_v, row) => formatDateTime(row.expiresAt),
  },
];
