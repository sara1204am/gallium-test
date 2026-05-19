'use client';

import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';
import { DataBrowser } from '@/components/DataBrowser';
import {
  listSystemLogs, listAuditLogs, listAppLogs,
  type SystemLogRow, type AuditLogRow, type AppLogRow,
} from '@/lib/api/logs';
import type { DataParams, DataPage } from '@/components/DataBrowser/types';
import { SYSTEM_LOG_COLUMNS, AUDIT_LOG_COLUMNS, APP_LOG_COLUMNS } from './_browser-schema';

type LogTab = 'system' | 'audit' | 'app';

export function LogsClient() {
  const t = useTranslations('adminPages');
  const [tab, setTab] = useState<LogTab>('system');

  const TAB_LABELS: Record<LogTab, string> = {
    system: t('logs.tabs.system'),
    audit: t('logs.tabs.audit'),
    app: t('logs.tabs.app'),
  };

  return (
    <div>
      <div style={styles.tabs}>
        {(['system', 'audit', 'app'] as LogTab[]).map((tabKey) => (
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

const styles: Record<string, React.CSSProperties> = {
  tabs: { display: 'flex', borderBottom: '1px solid var(--color-border)', marginBottom: 20 },
  tab: { background: 'none', border: 'none', borderBottom: '2px solid transparent', padding: '8px 16px', fontSize: 14, cursor: 'pointer', color: 'var(--color-muted)' },
  tabActive: { borderBottomColor: 'var(--color-primary)', color: 'var(--color-fg)', fontWeight: 500 },
};
