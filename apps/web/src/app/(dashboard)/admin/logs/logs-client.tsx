'use client';

import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';
import { DataBrowser } from '@/components/DataBrowser';
import {
  listSystemLogs, listAuditLogs, listAppLogs,
  type SystemLogRow, type AuditLogRow, type AppLogRow,
} from '@/lib/api/logs';
import type { EntityLogRow } from '@/lib/api/admin-logs';
import { ApiError } from '@/lib/api/auth';
import type { DataParams, DataPage } from '@/components/DataBrowser/types';
import {
  SYSTEM_LOG_COLUMNS,
  AUDIT_LOG_COLUMNS,
  APP_LOG_COLUMNS,
  ENTITY_LOG_COLUMNS,
} from './_browser-schema';
import { AiInsightsWidget } from './AiInsightsWidget';
import { SessionsBrowser } from './SessionsBrowser';

type LogTab = 'system' | 'audit' | 'app' | 'entity' | 'sessions';

export function LogsClient() {
  const t = useTranslations('adminLogs');
  const [tab, setTab] = useState<LogTab>('system');

  const TAB_LABELS: Record<LogTab, string> = {
    system: t('tabs.system'),
    audit: t('tabs.audit'),
    app: t('tabs.app'),
    entity: t('tabs.entity'),
    sessions: t('tabs.sessions'),
  };

  return (
    <div>
      <AiInsightsWidget />
      <div style={styles.tabs}>
        {(['system', 'audit', 'app', 'entity', 'sessions'] as LogTab[]).map((tabKey) => (
          <button
            key={tabKey}
            type="button"
            style={{ ...styles.tab, ...(tab === tabKey ? styles.tabActive : {}) }}
            onClick={() => setTab(tabKey)}
          >
            {TAB_LABELS[tabKey]}
          </button>
        ))}
      </div>
      {tab === 'system' && <SystemLogBrowser />}
      {tab === 'audit' && <AuditLogBrowser />}
      {tab === 'app' && <AppLogBrowser />}
      {tab === 'entity' && <EntityLogBrowser />}
      {tab === 'sessions' && <SessionsBrowser />}
    </div>
  );
}

function SystemLogBrowser() {
  const fetchData = useCallback(async (params: DataParams): Promise<DataPage<SystemLogRow>> => {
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
    return { rows: result.rows, nextCursor: result.nextCursor ?? undefined };
  }, []);

  return (
    <DataBrowser<SystemLogRow>
      moduleId="system-logs"
      columns={SYSTEM_LOG_COLUMNS}
      fetchData={fetchData}
      viewModes={['table']}
      exportFilename="system-logs"
    />
  );
}

function AuditLogBrowser() {
  const fetchData = useCallback(async (params: DataParams): Promise<DataPage<AuditLogRow>> => {
    const result = await listAuditLogs({
      cursor: params.cursor,
      limit: params.limit,
      logType: (params.filters.logType as string | undefined) || params.search,
      userId: params.filters.userId as string | undefined,
      from: params.filters.from as string | undefined,
      to: params.filters.to as string | undefined,
    });
    return { rows: result.rows, nextCursor: result.nextCursor ?? undefined };
  }, []);

  return (
    <DataBrowser<AuditLogRow>
      moduleId="audit-logs"
      columns={AUDIT_LOG_COLUMNS}
      fetchData={fetchData}
      viewModes={['table']}
      exportFilename="audit-logs"
    />
  );
}

function AppLogBrowser() {
  const fetchData = useCallback(async (params: DataParams): Promise<DataPage<AppLogRow>> => {
    const result = await listAppLogs({
      cursor: params.cursor,
      limit: params.limit,
      module: (params.filters.module as string | undefined) || params.search,
      level: params.filters.level as string | undefined,
      userId: params.filters.userId as string | undefined,
      from: params.filters.from as string | undefined,
      to: params.filters.to as string | undefined,
    });
    return { rows: result.rows, nextCursor: result.nextCursor ?? undefined };
  }, []);

  return (
    <DataBrowser<AppLogRow>
      moduleId="app-logs"
      columns={APP_LOG_COLUMNS}
      fetchData={fetchData}
      viewModes={['table']}
      exportFilename="app-logs"
    />
  );
}

function EntityLogBrowser() {
  const fetchData = useCallback(
    async (params: DataParams): Promise<DataPage<EntityLogRow>> => {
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
        try {
          body = JSON.parse(text);
        } catch {
          body = text;
        }
      }
      if (!res.ok) {
        const err = (body as { error?: { code?: string } } | null)?.error;
        throw new ApiError(res.status, err?.code ?? 'http_error');
      }
      const data = body as { rows: EntityLogRow[]; nextCursor: string | null };
      return { rows: data.rows, nextCursor: data.nextCursor ?? undefined };
    },
    [],
  );

  return (
    <DataBrowser<EntityLogRow>
      moduleId="entity-logs"
      columns={ENTITY_LOG_COLUMNS}
      fetchData={fetchData}
      viewModes={['table']}
      exportFilename="entity-logs"
    />
  );
}

const styles: Record<string, React.CSSProperties> = {
  tabs: { display: 'flex', borderBottom: '1px solid var(--color-border)', marginBottom: 20 },
  tab: { background: 'none', border: 'none', borderBottomWidth: 2, borderBottomStyle: 'solid', borderBottomColor: 'transparent', padding: '8px 16px', fontSize: 14, cursor: 'pointer', color: 'var(--color-muted)' },
  tabActive: { borderBottomColor: 'var(--color-primary)', color: 'var(--color-fg)', fontWeight: 500 },
};
