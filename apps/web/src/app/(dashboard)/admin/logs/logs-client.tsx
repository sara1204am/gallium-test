'use client';

import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  listSystemLogs, listAuditLogs, listAppLogs,
  listAuthLogs, listDmsLogs, listAiUsageLogs, listCommsLogs,
  listLibraryLogs, listAnonymizerLogs, listRetentionLogs,
} from '@/lib/api/logs';
import { ApiError } from '@/lib/api/auth';
import type { DataParams, DataPage } from '@/components/DataBrowser/types';
import type { EntityLogRow } from '@/lib/api/admin-logs';
import type { HistoryEntry } from '@/lib/api/beneficiary-detail';
import {
  SYSTEM_LOG_COLUMNS,
  AUDIT_LOG_COLUMNS,
  APP_LOG_COLUMNS,
  ENTITY_LOG_COLUMNS,
  AUTH_LOG_COLUMNS,
  DMS_LOG_COLUMNS,
  AI_USAGE_LOG_COLUMNS,
  COMMS_LOG_COLUMNS,
  LIBRARY_LOG_COLUMNS,
  ANONYMIZER_LOG_COLUMNS,
  RETENTION_LOG_COLUMNS,
} from './_browser-schema';
import { AiInsightsButton } from './AiInsightsWidget';
import { ArchiveDeleteButton } from './ArchiveDeleteButton';
import { ArchiveDeleteModal } from './ArchiveDeleteModal';
import { ArchiveListButton } from './ArchiveListButton';
import { ArchiveListModal } from './ArchiveListModal';
import { SessionsBrowser } from './SessionsBrowser';
import { LogBrowser } from './LogBrowser';
import { ChangeDetailsModal } from '../../beneficiaries/[id]/tabs/ChangeDetailsModal';

type LogTab =
  | 'system' | 'audit' | 'app' | 'entity' | 'sessions'
  | 'auth' | 'dms' | 'aiUsage' | 'comms' | 'library' | 'anonymizer' | 'retention';

const TAB_ORDER: LogTab[] = [
  'system', 'app', 'audit', 'entity', 'auth', 'sessions',
  'dms', 'library', 'comms', 'aiUsage', 'anonymizer', 'retention',
];

// PrimeIcon per tab — shown in the hover/focus tooltip that explains what each
// log source contains (the tab names alone are not always self-explanatory).
const TAB_ICONS: Record<LogTab, string> = {
  system: 'pi-server',
  app: 'pi-box',
  audit: 'pi-search',
  entity: 'pi-pencil',
  auth: 'pi-sign-in',
  sessions: 'pi-desktop',
  dms: 'pi-file',
  library: 'pi-book',
  comms: 'pi-comments',
  aiUsage: 'pi-sparkles',
  anonymizer: 'pi-eye-slash',
  retention: 'pi-calendar-times',
};

export function LogsClient() {
  const t = useTranslations('adminLogs');
  const [tab, setTab] = useState<LogTab>('system');
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archivesListOpen, setArchivesListOpen] = useState(false);

  const TAB_LABELS: Record<LogTab, string> = {
    system: t('tabs.system'),
    audit: t('tabs.audit'),
    app: t('tabs.app'),
    entity: t('tabs.entity'),
    sessions: t('tabs.sessions'),
    auth: t('tabs.auth'),
    dms: t('tabs.dms'),
    aiUsage: t('tabs.aiUsage'),
    comms: t('tabs.comms'),
    library: t('tabs.library'),
    anonymizer: t('tabs.anonymizer'),
    retention: t('tabs.retention'),
  };

  return (
    <div style={styles.root}>
      <div style={styles.fixed}>
        <div style={styles.tabsRow}>
          <div style={styles.tabs}>
            {TAB_ORDER.map((tabKey, i) => (
              <span key={tabKey} className="g-logtab-wrap">
                <button
                  type="button"
                  aria-describedby={`logtip-${tabKey}`}
                  style={{ ...styles.tab, ...(tab === tabKey ? styles.tabActive : {}) }}
                  onClick={() => setTab(tabKey)}
                >
                  {TAB_LABELS[tabKey]}
                </button>
                <span
                  role="tooltip"
                  id={`logtip-${tabKey}`}
                  className={`g-logtab-tip${i >= TAB_ORDER.length - 4 ? ' g-logtab-tip-end' : ''}`}
                >
                  <span className="g-logtab-tip-head">
                    <i className={`pi ${TAB_ICONS[tabKey]}`} aria-hidden />
                    <b>{TAB_LABELS[tabKey]}</b>
                  </span>
                  <span className="g-logtab-tip-desc">{t(`desc.${tabKey}`)}</span>
                </span>
              </span>
            ))}
          </div>
          <div style={styles.actions}>
            <AiInsightsButton />
            <ArchiveListButton onOpen={() => setArchivesListOpen(true)} />
            <ArchiveDeleteButton onOpen={() => setArchiveOpen(true)} />
          </div>
        </div>
      </div>
      <div style={styles.body}>
        {tab === 'system' && <SystemLogBrowser sourceLabel={TAB_LABELS.system} />}
        {tab === 'audit' && <AuditLogBrowser sourceLabel={TAB_LABELS.audit} />}
        {tab === 'app' && <AppLogBrowser sourceLabel={TAB_LABELS.app} />}
        {tab === 'entity' && <EntityLogBrowser />}
        {tab === 'sessions' && <SessionsBrowser sourceLabel={TAB_LABELS.sessions} />}
        {tab === 'auth' && <AuthLogBrowser sourceLabel={TAB_LABELS.auth} />}
        {tab === 'dms' && <DmsLogBrowser sourceLabel={TAB_LABELS.dms} />}
        {tab === 'aiUsage' && <AiUsageLogBrowser sourceLabel={TAB_LABELS.aiUsage} />}
        {tab === 'comms' && <CommsLogBrowser sourceLabel={TAB_LABELS.comms} />}
        {tab === 'library' && <LibraryLogBrowser sourceLabel={TAB_LABELS.library} />}
        {tab === 'anonymizer' && <AnonymizerLogBrowser sourceLabel={TAB_LABELS.anonymizer} />}
        {tab === 'retention' && <RetentionLogBrowser sourceLabel={TAB_LABELS.retention} />}
      </div>
      {archiveOpen ? (
        <ArchiveDeleteModal tab={tab} sourceLabel={TAB_LABELS[tab]} onClose={() => setArchiveOpen(false)} />
      ) : null}
      {archivesListOpen ? (
        <ArchiveListModal tab={tab} sourceLabel={TAB_LABELS[tab]} onClose={() => setArchivesListOpen(false)} />
      ) : null}
    </div>
  );
}

// ─── Per-source browsers (thin fetchData wrappers) ─────────────────────────────

function SystemLogBrowser({ sourceLabel }: { sourceLabel: string }) {
  const fetchData = useCallback(async (params: DataParams) => {
    const result = await listSystemLogs({
      cursor: params.cursor,
      limit: params.limit,
      endpoint: (params.filters.endpoint as string | undefined) || params.search,
      statusCode: params.filters.statusCode ? Number(params.filters.statusCode) : undefined,
      userId: params.filters.userId as string | undefined,
      actionType: params.filters.actionType as string | undefined,
      from: params.filters.from as string | undefined,
      to: params.filters.to as string | undefined,
    });
    return { rows: result.rows, nextCursor: result.nextCursor ?? undefined, total: result.total };
  }, []);
  return <LogBrowser moduleId="system-logs" columns={SYSTEM_LOG_COLUMNS} fetchData={fetchData} exportFilename="system-logs" sourceLabel={sourceLabel} />;
}

function AuditLogBrowser({ sourceLabel }: { sourceLabel: string }) {
  const fetchData = useCallback(async (params: DataParams) => {
    const result = await listAuditLogs({
      cursor: params.cursor,
      limit: params.limit,
      logType: (params.filters.logType as string | undefined) || params.search,
      userId: params.filters.userId as string | undefined,
      from: params.filters.from as string | undefined,
      to: params.filters.to as string | undefined,
    });
    return { rows: result.rows, nextCursor: result.nextCursor ?? undefined, total: result.total };
  }, []);
  return <LogBrowser moduleId="audit-logs" columns={AUDIT_LOG_COLUMNS} fetchData={fetchData} exportFilename="audit-logs" sourceLabel={sourceLabel} />;
}

function AppLogBrowser({ sourceLabel }: { sourceLabel: string }) {
  const fetchData = useCallback(async (params: DataParams) => {
    const result = await listAppLogs({
      cursor: params.cursor,
      limit: params.limit,
      module: (params.filters.module as string | undefined) || params.search,
      level: params.filters.level as string | undefined,
      userId: params.filters.userId as string | undefined,
      from: params.filters.from as string | undefined,
      to: params.filters.to as string | undefined,
    });
    return { rows: result.rows, nextCursor: result.nextCursor ?? undefined, total: result.total };
  }, []);
  return <LogBrowser moduleId="app-logs" columns={APP_LOG_COLUMNS} fetchData={fetchData} exportFilename="app-logs" sourceLabel={sourceLabel} />;
}

function EntityLogBrowser() {
  const t = useTranslations('adminLogs');
  const fetchData = useCallback(async (params: DataParams): Promise<DataPage<EntityLogRow>> => {
    const qs = new URLSearchParams();
    qs.set('limit', String(params.limit));
    if (params.cursor) qs.set('cursor', params.cursor);
    if (params.filters.userId) qs.set('userId', String(params.filters.userId));
    if (params.filters.model) qs.set('model', String(params.filters.model));
    if (params.filters.entityId) qs.set('entityId', String(params.filters.entityId));
    if (params.filters.operation) qs.set('operation', String(params.filters.operation));
    if (params.filters.from) qs.set('from', String(params.filters.from));
    if (params.filters.to) qs.set('to', String(params.filters.to));
    const res = await fetch(`/api/admin/logs/entity?${qs.toString()}`, { credentials: 'include' });
    const text = await res.text();
    let body: unknown = null;
    if (text) {
      try { body = JSON.parse(text); } catch { body = text; }
    }
    if (!res.ok) {
      const err = (body as { error?: { code?: string } } | null)?.error;
      throw new ApiError(res.status, err?.code ?? 'http_error');
    }
    const data = body as { rows: EntityLogRow[]; nextCursor: string | null; total?: number };
    return { rows: data.rows, nextCursor: data.nextCursor ?? undefined, total: data.total };
  }, []);
  return (
    <LogBrowser
      moduleId="entity-logs"
      columns={ENTITY_LOG_COLUMNS}
      fetchData={fetchData}
      exportFilename="entity-logs"
      sourceLabel={t('tabs.entity')}
      // Reuse the rich beneficiaries diff modal — EntityLogRow is structurally a
      // HistoryEntry (id/model/entityId/operation/userId/actor/diffJson/createdAt).
      renderDetail={(row, onClose) => <ChangeDetailsModal entry={row as HistoryEntry} onClose={onClose} />}
    />
  );
}

function AuthLogBrowser({ sourceLabel }: { sourceLabel: string }) {
  const fetchData = useCallback(async (params: DataParams) => {
    const result = await listAuthLogs({
      cursor: params.cursor,
      limit: params.limit,
      userId: (params.filters.userId as string | undefined) || params.search,
      actionType: params.filters.actionType as string | undefined,
      status: params.filters.status as string | undefined,
      from: params.filters.from as string | undefined,
      to: params.filters.to as string | undefined,
    });
    return { rows: result.rows, nextCursor: result.nextCursor ?? undefined, total: result.total };
  }, []);
  return <LogBrowser moduleId="auth-logs" columns={AUTH_LOG_COLUMNS} fetchData={fetchData} exportFilename="auth-logs" sourceLabel={sourceLabel} />;
}

function DmsLogBrowser({ sourceLabel }: { sourceLabel: string }) {
  const fetchData = useCallback(async (params: DataParams) => {
    const result = await listDmsLogs({
      cursor: params.cursor,
      limit: params.limit,
      userId: params.filters.userId as string | undefined,
      actionType: params.filters.actionType as string | undefined,
      model: (params.filters.model as string | undefined) || params.search,
      from: params.filters.from as string | undefined,
      to: params.filters.to as string | undefined,
    });
    return { rows: result.rows, nextCursor: result.nextCursor ?? undefined, total: result.total };
  }, []);
  return <LogBrowser moduleId="dms-logs" columns={DMS_LOG_COLUMNS} fetchData={fetchData} exportFilename="dms-logs" sourceLabel={sourceLabel} />;
}

function AiUsageLogBrowser({ sourceLabel }: { sourceLabel: string }) {
  const fetchData = useCallback(async (params: DataParams) => {
    const result = await listAiUsageLogs({
      cursor: params.cursor,
      limit: params.limit,
      userId: params.filters.userId as string | undefined,
      feature: (params.filters.feature as string | undefined) || params.search,
      surface: params.filters.surface as string | undefined,
      status: params.filters.status as string | undefined,
      from: params.filters.from as string | undefined,
      to: params.filters.to as string | undefined,
    });
    return { rows: result.rows, nextCursor: result.nextCursor ?? undefined, total: result.total };
  }, []);
  return <LogBrowser moduleId="ai-usage-logs" columns={AI_USAGE_LOG_COLUMNS} fetchData={fetchData} exportFilename="ai-usage-logs" sourceLabel={sourceLabel} />;
}

function CommsLogBrowser({ sourceLabel }: { sourceLabel: string }) {
  const fetchData = useCallback(async (params: DataParams) => {
    const result = await listCommsLogs({
      cursor: params.cursor,
      limit: params.limit,
      userId: params.filters.userId as string | undefined,
      actionType: params.filters.actionType as string | undefined,
      direction: params.filters.direction as string | undefined,
      from: params.filters.from as string | undefined,
      to: params.filters.to as string | undefined,
    });
    return { rows: result.rows, nextCursor: result.nextCursor ?? undefined, total: result.total };
  }, []);
  return <LogBrowser moduleId="comms-logs" columns={COMMS_LOG_COLUMNS} fetchData={fetchData} exportFilename="comms-logs" sourceLabel={sourceLabel} />;
}

function LibraryLogBrowser({ sourceLabel }: { sourceLabel: string }) {
  const fetchData = useCallback(async (params: DataParams) => {
    const result = await listLibraryLogs({
      cursor: params.cursor,
      limit: params.limit,
      userId: params.filters.userId as string | undefined,
      actionType: (params.filters.actionType as string | undefined) || params.search,
      from: params.filters.from as string | undefined,
      to: params.filters.to as string | undefined,
    });
    return { rows: result.rows, nextCursor: result.nextCursor ?? undefined, total: result.total };
  }, []);
  return <LogBrowser moduleId="library-logs" columns={LIBRARY_LOG_COLUMNS} fetchData={fetchData} exportFilename="library-logs" sourceLabel={sourceLabel} />;
}

function AnonymizerLogBrowser({ sourceLabel }: { sourceLabel: string }) {
  const fetchData = useCallback(async (params: DataParams) => {
    const result = await listAnonymizerLogs({
      cursor: params.cursor,
      limit: params.limit,
      status: params.filters.status as string | undefined,
      entityType: (params.filters.entityType as string | undefined) || params.search,
      from: params.filters.from as string | undefined,
      to: params.filters.to as string | undefined,
    });
    return { rows: result.rows, nextCursor: result.nextCursor ?? undefined, total: result.total };
  }, []);
  return <LogBrowser moduleId="anonymizer-logs" columns={ANONYMIZER_LOG_COLUMNS} fetchData={fetchData} exportFilename="anonymizer-logs" sourceLabel={sourceLabel} />;
}

function RetentionLogBrowser({ sourceLabel }: { sourceLabel: string }) {
  const fetchData = useCallback(async (params: DataParams) => {
    const result = await listRetentionLogs({
      cursor: params.cursor,
      limit: params.limit,
      policyId: (params.filters.policyId as string | undefined) || params.search,
      from: params.filters.from as string | undefined,
      to: params.filters.to as string | undefined,
    });
    return { rows: result.rows, nextCursor: result.nextCursor ?? undefined, total: result.total };
  }, []);
  return <LogBrowser moduleId="retention-logs" columns={RETENTION_LOG_COLUMNS} fetchData={fetchData} exportFilename="retention-logs" sourceLabel={sourceLabel} />;
}

const styles: Record<string, React.CSSProperties> = {
  root: { flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 },
  fixed: { flexShrink: 0 },
  body: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' },
  tabsRow: { display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, borderBottom: '1px solid var(--color-border)', marginBottom: 16 },
  tabs: { display: 'flex', flexWrap: 'wrap', minWidth: 0 },
  actions: { display: 'flex', alignItems: 'flex-end', gap: 8, flexShrink: 0 },
  tab: { background: 'none', border: 'none', borderBottomWidth: 2, borderBottomStyle: 'solid', borderBottomColor: 'transparent', padding: '8px 16px', fontSize: 14, cursor: 'pointer', color: 'var(--color-muted)' },
  tabActive: { borderBottomColor: 'var(--color-primary)', color: 'var(--color-fg)', fontWeight: 500 },
};
