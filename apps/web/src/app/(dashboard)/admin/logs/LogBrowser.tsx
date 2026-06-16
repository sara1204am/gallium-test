'use client';

import { useState } from 'react';
import { DataBrowser } from '@/components/DataBrowser';
import type { Row, DataParams, DataPage, BrowserColumn, RowAction } from '@/components/DataBrowser/types';
import { LogDetailModal } from './LogDetailModal';

// Shared wrapper for every /admin/logs tab: a slim (minimal) DataBrowser plus a
// row-click detail modal. `renderDetail` overrides the default generic modal
// (the entity tab reuses the rich diff modal); `rowActions` is used by the
// sessions tab for its revoke action. Routing all tabs through this keeps the
// 12 log tables visually and behaviourally identical.

export interface LogBrowserProps<R extends Row> {
  moduleId: string;
  columns: BrowserColumn<R>[];
  fetchData: (params: DataParams) => Promise<DataPage<R>>;
  exportFilename: string;
  /** Title shown in the default detail modal (the tab label). */
  sourceLabel: string;
  renderDetail?: (row: R, onClose: () => void) => React.ReactNode;
  rowActions?: RowAction<R>[];
}

export function LogBrowser<R extends Row>({
  moduleId,
  columns,
  fetchData,
  exportFilename,
  sourceLabel,
  renderDetail,
  rowActions,
}: LogBrowserProps<R>) {
  const [detail, setDetail] = useState<R | null>(null);
  return (
    <>
      <DataBrowser<R>
        minimal
        moduleId={moduleId}
        columns={columns}
        fetchData={fetchData}
        viewModes={['table']}
        exportFilename={exportFilename}
        onRowClick={setDetail}
        rowActions={rowActions}
      />
      {detail
        ? renderDetail
          ? renderDetail(detail, () => setDetail(null))
          : <LogDetailModal row={detail} title={sourceLabel} onClose={() => setDetail(null)} />
        : null}
    </>
  );
}
