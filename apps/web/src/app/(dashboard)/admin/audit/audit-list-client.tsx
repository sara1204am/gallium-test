'use client';

import { useCallback } from 'react';
import { DataBrowser } from '@/components/DataBrowser';
import { listAuditLogs, type AuditLogRow } from '@/lib/api/logs';
import type { DataParams, DataPage } from '@/components/DataBrowser/types';
import { AUDIT_ACCESS_COLUMNS } from './_browser-schema';

export function AuditListClient() {
  const fetchData = useCallback(
    async (params: DataParams): Promise<DataPage<AuditLogRow>> => {
      const result = await listAuditLogs({
        cursor: params.cursor,
        limit: params.limit,
        userId: params.filters.userId as string | undefined,
        logType: params.filters.logType as string | undefined,
        from: params.filters.from as string | undefined,
        to: params.filters.to as string | undefined,
      });
      return { rows: result.rows, nextCursor: result.nextCursor ?? undefined };
    },
    [],
  );

  return (
    <DataBrowser<AuditLogRow>
      moduleId="audit-access"
      columns={AUDIT_ACCESS_COLUMNS}
      fetchData={fetchData}
      exportFilename="audit-log"
      viewModes={['table']}
      syncUrl
    />
  );
}
