'use client';

import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { useQueryClient } from '@tanstack/react-query';
import { DataBrowser } from '@/components/DataBrowser';
import type { BulkAction, DataPage, DataParams, RowAction } from '@/components/DataBrowser/types';
import {
  bulkDeleteDocuments,
  deleteDocument,
  getDownload,
  listDocuments,
  type DmsListItem,
} from '@/lib/api/dms';
import { ApiError } from '@/lib/api/client';
import { DeleteConfirmDialog } from '@/components/DeleteConfirmDialog';
import { useConfirmDelete } from '@/hooks/useConfirmDelete';
import { buildDmsColumns } from './_browser-schema';
import { DmsPreviewDialog } from '@/components/dms/DmsPreviewDialog';
import { DmsUploadDialog } from '@/components/dms/DmsUploadDialog';
import { DmsEditDialog } from '@/components/dms/DmsEditDialog';
import { DmsFileCard } from '@/components/dms/DmsFileCard';

const DMS_QUERY_KEY = ['dms', 'list'] as const;

export function DmsListClient() {
  const t = useTranslations('dashboardPages');
  const queryClient = useQueryClient();
  const [showUpload, setShowUpload] = useState(false);
  const [preview, setPreview] = useState<DmsListItem | null>(null);
  const [editDoc, setEditDoc] = useState<DmsListItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { confirmation, showConfirm, handleConfirm, handleCancel } = useConfirmDelete();

  const resolveError = useCallback(
    (e: unknown): string => {
      if (e instanceof ApiError) {
        if (e.code === 'invalid') return t('dms.errors.invalid');
        if (e.code === 'dms_write_denied') return t('dms.errors.writeDenied');
        return `Error: ${e.code} (${e.status}).`;
      }
      return e instanceof Error ? e.message : t('dms.errors.unknown');
    },
    [t],
  );

  const columns = useMemo(
    () =>
      buildDmsColumns({
        name: t('dms.colName'),
        category: t('dms.colCategory'),
        size: t('dms.colSize'),
        scan: t('dms.colScan'),
        created: t('dms.colCreated'),
        scanLabels: {
          clean: t('dms.scanClean'),
          infected: t('dms.scanInfected'),
          pending: t('dms.scanPending'),
        },
      }),
    [t],
  );

  const fetchData = useCallback(
    async (params: DataParams): Promise<DataPage<DmsListItem>> => {
      const sort = params.sort ? `${params.sort.field}:${params.sort.dir}` : undefined;
      const result = await listDocuments({
        cursor: params.cursor,
        limit: params.limit,
        sort,
        search: params.search,
      });
      return { rows: result.items, nextCursor: result.nextCursor, total: result.total };
    },
    [],
  );

  const triggerRefresh = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: DMS_QUERY_KEY });
  }, [queryClient]);

  const onPreview = useCallback((row: DmsListItem) => {
    setPreview(row);
  }, []);

  const onDownload = useCallback(
    async (row: DmsListItem) => {
      try {
        const info = await getDownload(row.id);
        window.open(info.url, '_blank', 'noopener,noreferrer');
      } catch (e) {
        setError(resolveError(e));
      }
    },
    [resolveError],
  );

  const onSingleDelete = useCallback(
    (row: DmsListItem) => {
      showConfirm(t('dms.actions.delete'), t('dms.deleteConfirm', { name: row.name }), async () => {
        try {
          await deleteDocument(row.id);
          triggerRefresh();
        } catch (e) {
          setError(resolveError(e));
        }
      });
    },
    [resolveError, showConfirm, t, triggerRefresh],
  );

  const onBulkDelete = useCallback(
    (ids: string[]) => {
      showConfirm(
        t('dms.bulkDelete.title'),
        t('dms.bulkDelete.body', { count: ids.length }),
        async () => {
          try {
            const r = await bulkDeleteDocuments(ids);
            if (r.failed.length > 0) {
              setError(
                t('dms.bulkDelete.partial', { deleted: r.deleted.length, total: ids.length }),
              );
            }
            triggerRefresh();
          } catch (e) {
            setError(resolveError(e));
          }
        },
      );
    },
    [resolveError, showConfirm, t, triggerRefresh],
  );

  const rowActions: RowAction<DmsListItem>[] = useMemo(
    () => [
      { label: t('dms.actions.edit'), onClick: (r) => setEditDoc(r) },
      { label: t('dms.actions.download'), onClick: onDownload, disabled: (r) => r.scanStatus === 'INFECTED' },
      { label: t('dms.actions.delete'), danger: true, onClick: onSingleDelete },
    ],
    [onDownload, onSingleDelete, t],
  );

  const bulkActions: BulkAction[] = useMemo(
    () => [{ label: t('dms.bulkDelete.action'), danger: true, onClick: onBulkDelete }],
    [onBulkDelete, t],
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button
          label={t('dms.uploadBtn')}
          icon="pi pi-upload"
          onClick={() => setShowUpload(true)}
        />
      </div>

      <DmsUploadDialog
        visible={showUpload}
        onHide={() => setShowUpload(false)}
        onUploaded={triggerRefresh}
      />

      {error && (
        <p
          style={{
            color: 'var(--color-danger)',
            fontSize: 13,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 'var(--radius)',
            padding: '8px 10px',
          }}
        >
          {error}
        </p>
      )}

      <DataBrowser<DmsListItem>
        moduleId="dms"
        columns={columns}
        fetchData={fetchData}
        rowKey="id"
        rowActions={rowActions}
        bulkActions={bulkActions}
        onRowClick={onPreview}
        exportFilename="documents"
        viewModes={['card', 'table']}
        syncUrl
        renderCard={(row, ctx) => (
          <DmsFileCard
            doc={row}
            selected={ctx.selected}
            onToggle={ctx.onToggle}
            onPreview={() => setPreview(row)}
            onDownload={() => onDownload(row)}
            onDelete={() => onSingleDelete(row)}
          />
        )}
      />

      <DmsPreviewDialog
        doc={preview}
        onClose={() => setPreview(null)}
        onDownload={(d) => onDownload(d)}
        onDelete={(d) => onSingleDelete(d)}
        onEdit={(d) => {
          setPreview(null);
          setEditDoc(d);
        }}
      />
      <DmsEditDialog doc={editDoc} onHide={() => setEditDoc(null)} onSaved={triggerRefresh} />
      <DeleteConfirmDialog
        confirmation={confirmation}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
        loading={confirmation?.loading ?? false}
      />
    </div>
  );
}
