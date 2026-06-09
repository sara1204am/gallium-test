'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from 'primereact/button';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { AppDialog } from '@/components/ui/AppDialog';
import { ProgressSpinner } from 'primereact/progressspinner';
import { useTranslations } from 'next-intl';
import { useImportBatch, useImportBatchDiff, useImportRollback } from '@/hooks/useImportWizard';
import { useImportExecution } from '@/hooks/useImportExecution';
import { ImportPreviewTable, type ImportPreviewRow } from '../../_components/ImportPreviewTable';
import { ImportErrorPanel } from '../../_components/ImportErrorPanel';
import { ImportProgressBar } from '../../_components/ImportProgressBar';
import { QualityReportPanel } from '../../_components/QualityReportPanel';
import { useImportQuality } from '@/hooks/useImportQuality';
import { useImportErrorExplainer } from '@/hooks/useImportErrorExplainer';
import { useQueryClient } from '@tanstack/react-query';
import { importKeys } from '@/hooks/useImportWizard';

export function ImportBatchDetailClient({ batchId }: { batchId: string }) {
  const t = useTranslations('dashboardPages.adminImport');
  const qc = useQueryClient();
  const detail = useImportBatch(batchId, { include: 'rows' });
  const diff = useImportBatchDiff(batchId);
  const rollback = useImportRollback(batchId);
  const [showRollback, setShowRollback] = useState(false);

  const jobId = detail.data?.batch?.jobId ?? null;
  const exec = useImportExecution(jobId);

  const quality = useImportQuality(batchId);
  const explain = useImportErrorExplainer(batchId);
  const qualityData = qc.getQueryData<typeof quality.data>([...importKeys.batch(batchId), 'quality']) ?? null;
  const explainData = qc.getQueryData<typeof explain.data>([...importKeys.batch(batchId), 'explain']) ?? null;

  if (detail.isLoading) {
    return (
      <div className="flex items-center justify-center" style={{ padding: 40 }}>
        <ProgressSpinner />
      </div>
    );
  }

  if (detail.isError || !detail.data?.batch) {
    return (
      <div className="flex flex-col gap-3">
        <p style={{ color: 'var(--color-danger, #dc2626)' }}>{t('detail.loadError')}</p>
        <Link href="/admin/import/history">{t('detail.backToHistory')}</Link>
      </div>
    );
  }

  const batch = detail.data.batch;
  const rowsData = detail.data.rows ?? [];
  const columns = batch.mapping ? Object.values(batch.mapping) : [];

  const previewRows: ImportPreviewRow[] = rowsData.map((r) => ({
    rowIndex: r.rowIndex,
    status: r.status,
    operation: r.operation,
    fieldErrors: r.fieldErrors,
    data: r.diffJson
      ? Object.fromEntries(
          Object.entries(r.diffJson as Record<string, { from: unknown; to: unknown }>).map(([k, v]) => [k, String(v.to ?? '')]),
        )
      : {},
    diff: (r.diffJson as Record<string, { from: unknown; to: unknown }>) ?? undefined,
  }));

  const canRollback = batch.status === 'DONE' || batch.status === 'PARTIAL';

  return (
    <div className="flex flex-col gap-6">
      <header
        className="flex flex-col gap-1"
        style={{ paddingBottom: 16, borderBottom: '1px solid var(--color-border)' }}
      >
        <p style={{ margin: 0, color: 'var(--color-muted)', fontSize: 13 }}>
          <Link href="/admin/import">Admin / Import</Link> /{' '}
          <Link href="/admin/import/history">{t('history.title')}</Link> /{' '}
          <code>{batchId.slice(0, 8)}…</code>
        </p>
        <h1 style={{ margin: '4px 0 0', fontSize: 22, fontWeight: 600 }}>{t('detail.title')}</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--color-muted)' }}>
          <code style={{ fontSize: 12 }}>{batchId}</code>
        </p>
      </header>

      <div
        className="grid gap-4"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}
      >
        <Meta label={t('detail.entity')} value={batch.entityType} />
        <Meta label={t('detail.level')} value={t(`level.${batch.level.toLowerCase()}`)} />
        <Meta
          label={t('detail.status')}
          value={t(`status.${batch.status.toLowerCase()}`)}
        />
        <Meta label={t('detail.totalRows')} value={batch.totalRows.toLocaleString()} />
        <Meta label={t('detail.imported')} value={batch.importedCount.toLocaleString()} accent="green" />
        <Meta label={t('detail.failed')} value={batch.failedCount.toLocaleString()} accent={batch.failedCount > 0 ? 'red' : undefined} />
        <Meta label={t('detail.file')} value={batch.fileName} mono />
        <Meta label={t('detail.strategy')} value={t(`strategy.${batch.duplicateStrategy}`)} />
      </div>

      {jobId && (batch.status === 'QUEUED' || batch.status === 'EXECUTING' || batch.status === 'VALIDATING') && (
        <div
          className="flex flex-col gap-3"
          style={{
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius)',
            padding: '14px 16px',
            background: 'var(--color-bg)',
          }}
        >
          <div className="flex items-center gap-2" style={{ fontWeight: 600 }}>
            <i className="pi pi-spin pi-spinner" />
            {t('detail.runningTitle', { status: t(`status.${batch.status.toLowerCase()}`) })}
          </div>
          {exec.progress && (
            <ImportProgressBar
              processed={exec.progress.processed}
              total={exec.progress.total}
              rate={exec.progress.rate}
              etaSeconds={exec.progress.etaSeconds}
            />
          )}
          {!exec.connected && (
            <p style={{ fontSize: 12, color: 'var(--color-muted)', margin: 0 }}>
              {t('detail.wsNotConnected')}
            </p>
          )}
        </div>
      )}

      {canRollback && (
        <div className="flex justify-end">
          <Button
            type="button"
            label={t('detail.rollback')}
            icon="pi pi-undo"
            severity="danger"
            outlined
            onClick={() => setShowRollback(true)}
          />
        </div>
      )}

      <div className="grid gap-4" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)' }}>
        <QualityReportPanel
          report={qualityData ?? null}
          loading={quality.isPending}
          error={quality.isError ? (quality.error as Error).message : null}
          onRefresh={() => quality.mutate()}
        />
        <ImportErrorPanel
          explanation={explainData ?? null}
          loading={explain.isPending}
          error={explain.isError ? (explain.error as Error).message : null}
          onRefresh={() => explain.mutate()}
        />
      </div>

      {previewRows.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{t('detail.rowsTitle')}</h2>
          <ImportPreviewTable
            rows={previewRows}
            columns={columns}
            showDiff={Boolean(diff.data?.diffs?.length)}
            pageSize={20}
          />
        </div>
      )}

      {diff.data?.diffs && diff.data.diffs.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{t('detail.diffTitle')}</h2>
          <DataTable value={diff.data.diffs} size="small" paginator rows={10}>
            <Column
              header="#"
              body={(r) => r.rowIndex + 1}
              style={{ width: 60 }}
            />
            <Column
              header={t('detail.diffEntityId')}
              body={(r) => <code style={{ fontSize: 12 }}>{r.entityId?.slice(0, 8) ?? '—'}</code>}
            />
            <Column
              header={t('detail.diffChanges')}
              body={(r) => (
                <div className="flex flex-wrap gap-1" style={{ fontSize: 11 }}>
                  {Object.keys(r.diff).slice(0, 5).map((field) => (
                    <span
                      key={field}
                      style={{
                        padding: '1px 6px',
                        borderRadius: 8,
                        background: '#dbeafe',
                        color: '#1e40af',
                      }}
                    >
                      {field}
                    </span>
                  ))}
                  {Object.keys(r.diff).length > 5 && (
                    <span style={{ color: 'var(--color-muted)' }}>+{Object.keys(r.diff).length - 5}</span>
                  )}
                </div>
              )}
            />
          </DataTable>
        </div>
      )}

      <AppDialog
        header={t('detail.rollbackTitle')}
        visible={showRollback}
        onHide={() => setShowRollback(false)}
        style={{ width: 420 }}
        modal
      >
        <p style={{ fontSize: 14 }}>{t('detail.rollbackConfirm', { entity: batch.entityType, batchId })}</p>
        <div className="flex justify-end gap-2 mt-3">
          <Button
            label={t('cancel')}
            severity="secondary"
            outlined
            onClick={() => setShowRollback(false)}
            size="small"
          />
          <Button
            label={t('detail.rollbackConfirmBtn')}
            icon="pi pi-undo"
            severity="danger"
            size="small"
            loading={rollback.isPending}
            onClick={() =>
              rollback.mutate(undefined, {
                onSuccess: () => {
                  setShowRollback(false);
                  detail.refetch();
                },
              })
            }
          />
        </div>
      </AppDialog>
    </div>
  );
}

function Meta({
  label,
  value,
  accent,
  mono,
}: {
  label: string;
  value: string;
  accent?: 'green' | 'red';
  mono?: boolean;
}) {
  const color = accent === 'green' ? '#065f46' : accent === 'red' ? 'var(--color-danger, #dc2626)' : undefined;
  return (
    <div
      className="flex flex-col gap-1"
      style={{
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius)',
        padding: '10px 12px',
        background: 'var(--color-bg)',
      }}
    >
      <span style={{ fontSize: 11, color: 'var(--color-muted)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
        {label}
      </span>
      <span style={{ fontSize: 14, fontWeight: 500, color, fontFamily: mono ? 'monospace' : undefined }}>
        {value}
      </span>
    </div>
  );
}
