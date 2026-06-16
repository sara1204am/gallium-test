import type { ReactNode } from 'react';
import type { BrowserColumn } from '@/components/DataBrowser/types';
import type {
  LogActor,
  SystemLogRow,
  AuditLogRow,
  AppLogRow,
  AuthLogRow,
  DmsLogRow,
  AiUsageLogRow,
  CommsLogRow,
  LibraryLogRow,
  AnonymizerLogRow,
  RetentionLogRow,
} from '@/lib/api/logs';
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

// Shared "who did it" cell: the actor's full name on top + email muted below.
// Falls back to a shortened raw id (or em-dash) when the actor is unresolved.
// Used by every log table so the acting user is shown consistently.
function ActorCell({ actor, fallbackId }: { actor: LogActor | null; fallbackId?: string | null }) {
  if (!actor) return <span>{fallbackId ? shortId(fallbackId) : '—'}</span>;
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', lineHeight: 1.25, maxWidth: 220, overflow: 'hidden' }}>
      <span style={{ fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{actor.name}</span>
      {actor.email ? (
        <span style={{ fontSize: 11, color: 'var(--color-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {actor.email}
        </span>
      ) : null}
    </span>
  );
}

// Sessions carry a nested user/beneficiary principal (not a resolved `actor`);
// derive a LogActor-shaped object so the same ActorCell renders name + email.
function sessionPrincipal(row: SessionRow): LogActor | null {
  const p = row.user ?? row.beneficiary;
  if (!p) return null;
  const name = [p.firstName, p.lastName].filter(Boolean).join(' ').trim() || p.username || p.email || p.id;
  return { id: p.id, name, email: p.email ?? null };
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

function Badge({ text, bg, color }: { text: string; bg: string; color: string }) {
  return (
    <span style={{ display: 'inline-block', padding: '1px 6px', borderRadius: 8, fontSize: 11, fontWeight: 500, background: bg, color }}>
      {text}
    </span>
  );
}

const STATUS_OK = new Set(['success', 'ok', 'completed', 'done', 'allowed']);
const STATUS_BAD = new Set(['error', 'failed', 'failure', 'denied', 'blocked']);

function StatusBadge({ status }: { status: string | null }) {
  if (!status) return <>—</>;
  const key = status.toLowerCase();
  if (STATUS_OK.has(key)) return <Badge text={status} bg="#d1fae5" color="#065f46" />;
  if (STATUS_BAD.has(key)) return <Badge text={status} bg="#fee2e2" color="#991b1b" />;
  return <Badge text={status} bg="#fef3c7" color="#92400e" />;
}

function SuccessBadge({ success }: { success: boolean }) {
  return success
    ? <Badge text="✓" bg="#d1fae5" color="#065f46" />
    : <Badge text="✗" bg="#fee2e2" color="#991b1b" />;
}

function SurfaceBadge({ surface }: { surface: string }) {
  const map: Record<string, { bg: string; color: string }> = {
    web: { bg: '#dbeafe', color: '#1e40af' },
    'mcp-runtime': { bg: '#ede9fe', color: '#5b21b6' },
    portal: { bg: '#fef3c7', color: '#92400e' },
  };
  const s = map[surface] ?? { bg: '#f1f5f9', color: '#475569' };
  return <Badge text={surface} bg={s.bg} color={s.color} />;
}

function shortCode(value: string, head = 12): ReactNode {
  return <code style={{ fontFamily: 'monospace', fontSize: 11 }}>{value.length > head ? `${value.slice(0, head)}…` : value}</code>;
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
    render: (_v, row) => <ActorCell actor={row.actor} fallbackId={row.userId} />,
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
    render: (_v, row) => <ActorCell actor={row.actor} fallbackId={row.adminUserId} />,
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
    render: (_v, row) => <ActorCell actor={row.actor} fallbackId={row.userId} />,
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
    render: (_v, row) => <ActorCell actor={row.actor} fallbackId={row.userId} />,
  },
];

// AUTH-005 — Active sessions browser. Kind, principal, agent/ip (truncated
// so the security-paste is not over-shared in the table view), timestamps.
function shortId(value: string | null | undefined, head = 8, tail = 4): string {
  if (!value) return '—';
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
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
    render: (_v, row) => <ActorCell actor={sessionPrincipal(row)} fallbackId={row.userId ?? row.beneficiaryId} />,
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

export const AUTH_LOG_COLUMNS: BrowserColumn<AuthLogRow>[] = [
  {
    key: 'createdAt',
    header: 'Time',
    sortable: true,
    render: (_v, row) => formatDateTime(row.createdAt),
  },
  {
    key: 'actionType',
    header: 'Action',
    filterable: true,
    filterType: 'text',
    render: (_v, row) => row.actionType ?? '—',
  },
  {
    key: 'status',
    header: 'Status',
    filterable: true,
    filterType: 'select',
    filterOptions: [
      { label: 'Success', value: 'success' },
      { label: 'Failed', value: 'failed' },
    ],
    render: (_v, row) => <StatusBadge status={row.status} />,
  },
  {
    key: 'authType',
    header: 'Auth type',
    render: (_v, row) => row.authType ?? '—',
  },
  {
    key: 'actor',
    header: 'User',
    render: (_v, row) => <ActorCell actor={row.actor} fallbackId={row.userId} />,
  },
  {
    key: 'ip',
    header: 'IP',
    render: (_v, row) => row.ip ?? '—',
  },
  {
    key: 'platform',
    header: 'Platform',
    render: (_v, row) => row.platform ?? '—',
  },
];

export const DMS_LOG_COLUMNS: BrowserColumn<DmsLogRow>[] = [
  {
    key: 'createdAt',
    header: 'Time',
    sortable: true,
    render: (_v, row) => formatDateTime(row.createdAt),
  },
  {
    key: 'actionType',
    header: 'Action',
    filterable: true,
    filterType: 'text',
    render: (_v, row) => row.actionType,
  },
  {
    key: 'model',
    header: 'Model',
    filterable: true,
    filterType: 'text',
    render: (_v, row) => <code style={{ fontFamily: 'monospace', fontSize: 11 }}>{row.model}</code>,
  },
  {
    key: 'fileName',
    header: 'File',
    render: (_v, row) => row.fileName ?? '—',
  },
  {
    key: 'success',
    header: 'Success',
    render: (_v, row) => <SuccessBadge success={row.success} />,
  },
  {
    key: 'actor',
    header: 'User',
    render: (_v, row) => <ActorCell actor={row.actor} fallbackId={row.userId} />,
  },
  {
    key: 'ipAddress',
    header: 'IP',
    render: (_v, row) => row.ipAddress ?? '—',
  },
];

export const AI_USAGE_LOG_COLUMNS: BrowserColumn<AiUsageLogRow>[] = [
  {
    key: 'createdAt',
    header: 'Time',
    sortable: true,
    render: (_v, row) => formatDateTime(row.createdAt),
  },
  {
    key: 'feature',
    header: 'Feature',
    filterable: true,
    filterType: 'text',
    render: (_v, row) => row.feature,
  },
  {
    key: 'surface',
    header: 'Surface',
    filterable: true,
    filterType: 'select',
    filterOptions: [
      { label: 'Web', value: 'web' },
      { label: 'MCP runtime', value: 'mcp-runtime' },
      { label: 'Portal', value: 'portal' },
    ],
    render: (_v, row) => <SurfaceBadge surface={row.surface} />,
  },
  {
    key: 'model',
    header: 'Model',
    render: (_v, row) => <code style={{ fontFamily: 'monospace', fontSize: 11 }}>{row.model}</code>,
  },
  {
    key: 'inputTokens',
    header: 'In',
    render: (_v, row) => row.inputTokens,
  },
  {
    key: 'outputTokens',
    header: 'Out',
    render: (_v, row) => row.outputTokens,
  },
  {
    key: 'durationMs',
    header: 'Duration ms',
    render: (_v, row) => row.durationMs,
  },
  {
    key: 'status',
    header: 'Status',
    filterable: true,
    filterType: 'select',
    filterOptions: [
      { label: 'Success', value: 'success' },
      { label: 'Error', value: 'error' },
    ],
    render: (_v, row) => <StatusBadge status={row.status} />,
  },
  {
    key: 'actor',
    header: 'User',
    render: (_v, row) => <ActorCell actor={row.actor} fallbackId={row.userId} />,
  },
];

export const COMMS_LOG_COLUMNS: BrowserColumn<CommsLogRow>[] = [
  {
    key: 'createdAt',
    header: 'Time',
    sortable: true,
    render: (_v, row) => formatDateTime(row.createdAt),
  },
  {
    key: 'actionType',
    header: 'Action',
    filterable: true,
    filterType: 'text',
    render: (_v, row) => row.actionType,
  },
  {
    key: 'direction',
    header: 'Direction',
    filterable: true,
    filterType: 'select',
    filterOptions: [
      { label: 'In', value: 'in' },
      { label: 'Out', value: 'out' },
    ],
    render: (_v, row) => row.direction,
  },
  {
    key: 'subject',
    header: 'Subject',
    render: (_v, row) => row.subject ?? '—',
  },
  {
    key: 'contactId',
    header: 'Contact',
    render: (_v, row) => shortCode(row.contactId),
  },
  {
    key: 'actor',
    header: 'User',
    render: (_v, row) => <ActorCell actor={row.actor} fallbackId={row.userId} />,
  },
];

export const LIBRARY_LOG_COLUMNS: BrowserColumn<LibraryLogRow>[] = [
  {
    key: 'createdAt',
    header: 'Time',
    sortable: true,
    render: (_v, row) => formatDateTime(row.createdAt),
  },
  {
    key: 'actionType',
    header: 'Action',
    filterable: true,
    filterType: 'text',
    render: (_v, row) => row.actionType,
  },
  {
    key: 'libraryId',
    header: 'Library',
    render: (_v, row) => shortCode(row.libraryId),
  },
  {
    key: 'actor',
    header: 'User',
    render: (_v, row) => <ActorCell actor={row.actor} fallbackId={row.userId} />,
  },
  {
    key: 'ipAddress',
    header: 'IP',
    render: (_v, row) => row.ipAddress ?? '—',
  },
];

export const ANONYMIZER_LOG_COLUMNS: BrowserColumn<AnonymizerLogRow>[] = [
  {
    key: 'createdAt',
    header: 'Time',
    sortable: true,
    render: (_v, row) => formatDateTime(row.createdAt),
  },
  {
    key: 'entityType',
    header: 'Entity type',
    filterable: true,
    filterType: 'text',
    render: (_v, row) => row.entityType,
  },
  {
    key: 'entityId',
    header: 'Entity ID',
    render: (_v, row) => shortCode(row.entityId),
  },
  {
    key: 'status',
    header: 'Status',
    filterable: true,
    filterType: 'select',
    filterOptions: [
      { label: 'Pending', value: 'pending' },
      { label: 'Completed', value: 'completed' },
      { label: 'Failed', value: 'failed' },
    ],
    render: (_v, row) => <StatusBadge status={row.status} />,
  },
  {
    key: 'fieldsRedacted',
    header: 'Fields',
    render: (_v, row) => row.fieldsRedacted.length,
  },
  {
    key: 'requestedBy',
    header: 'Requested by',
    render: (_v, row) => <ActorCell actor={row.actor} fallbackId={row.requestedBy} />,
  },
  {
    key: 'completedAt',
    header: 'Completed',
    render: (_v, row) => (row.completedAt ? formatDateTime(row.completedAt) : '—'),
  },
];

export const RETENTION_LOG_COLUMNS: BrowserColumn<RetentionLogRow>[] = [
  {
    key: 'ranAt',
    header: 'Time',
    sortable: true,
    render: (_v, row) => formatDateTime(row.ranAt),
  },
  {
    key: 'policyId',
    header: 'Policy',
    filterable: true,
    filterType: 'text',
    render: (_v, row) => row.policy?.label ?? row.policyId,
  },
  {
    key: 'deletedCount',
    header: 'Deleted',
    render: (_v, row) => row.deletedCount,
  },
  {
    key: 'thresholdAt',
    header: 'Threshold',
    render: (_v, row) => formatDateTime(row.thresholdAt),
  },
];
