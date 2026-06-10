'use client';

// Form Engine — Workbench detail panel (spec §5, right column).
//
// Faithful port of the prototype's right detail (tmp/form_engine/src/workbench.jsx).
// Three stacked warm surface cards (sticky to the viewport):
//   1. Header card     — title + StatusBadge + meta line (mono uid · filename ·
//      size · v{currentVersion}) + a primary "Open in editor" button.
//   2. Pipeline card   — "INGEST PIPELINE" eyebrow + the 5-step IngestPipeline
//      tracker, then a `<dl>` of detected metadata (document type, languages,
//      AI confidence, fields in schema).
//   3. Re-analyze card — soft accent→pink gradient with a cloud tile, copy,
//      and a Re-analyze action (wired Phase 8b via `useAnalyzeWorkbenchForm`).
//
// The editor link resolves by `uid` (the stable identity) when present, falling
// back to `id` only when a form has no uid yet. Live ingest progress (Phase 8b)
// arrives via the `progress` prop fed by the Workbench's WS subscription, and
// advances both the IngestPipeline status and a slim progress bar under it.

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { ProgressBar } from 'primereact/progressbar';
import type { WorkbenchForm, WorkbenchFormStatus } from '@ga10/shared';
import { Flag } from '@/components/Flag';
import { StatusBadge } from '../ui/StatusBadge';
import { IngestPipeline } from '../ui/IngestPipeline';
import { Card } from '../ui/Card';
import { useAnalyzeWorkbenchForm } from '../hooks/useFormEngine';
import type { IngestProgress } from '../hooks/useWorkbenchIngestProgress';
import { PivotStatusBadge } from '../dashboard/PivotStatusBadge';

export interface WorkbenchDetailProps {
  form: WorkbenchForm;
  /** Live ingest progress for this form (from the Workbench WS subscription). */
  progress?: IngestProgress;
}

/** Human-readable byte size (e.g. `93.0 KB`). */
function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** i;
  return `${i === 0 ? value : value.toFixed(1)} ${units[i]}`;
}

export function WorkbenchDetail({ form, progress }: WorkbenchDetailProps) {
  const t = useTranslations('formEngine.workbench');
  const tPipe = useTranslations('formEngine.pipeline');
  const analyze = useAnalyzeWorkbenchForm();

  // Editor link keys off the stable uid; fall back to the row id when absent.
  const editorKey = form.uid ?? form.id;
  const detectedLanguages = form.detectedLanguages ?? [];
  const confidence =
    form.confidence != null ? `${Math.round(form.confidence * 100)}%` : t('notDetected');

  // A run is active when live WS progress exists (without an error) or the DB
  // row is mid-analysis. The pipeline status prefers the live WS status so it
  // advances ahead of the 3s poll.
  const liveStatus = progress && !progress.error ? progress.status : undefined;
  const pipelineStatus: WorkbenchFormStatus = (liveStatus ?? form.status) as WorkbenchFormStatus;
  const isAnalyzing =
    (!!progress && !progress.error) ||
    form.status === 'analyzing' ||
    analyze.isPending;

  function handleReanalyze() {
    analyze.mutate(form.id);
  }

  return (
    <div className="fe-wb-detail">
      {/* 1 — Header card */}
      <Card>
        <div className="fe-wb-detail-head">
          <div className="fe-wb-detail-head-body">
            <div className="fe-wb-detail-title-row">
              <h2 className="fe-wb-detail-title">{form.title}</h2>
              <StatusBadge status={form.status} />
              <PivotStatusBadge formDefinitionId={form.id} />
            </div>
            <p className="fe-wb-detail-meta">
              {form.uid && <span className="fe-mono">{form.uid}</span>}
              {form.uid && form.fileName && (
                <span className="fe-wb-detail-meta-sep" aria-hidden>
                  ·
                </span>
              )}
              {form.fileName && <span>{form.fileName}</span>}
              {form.fileSize > 0 && (
                <>
                  <span className="fe-wb-detail-meta-sep" aria-hidden>
                    ·
                  </span>
                  <span>{formatSize(form.fileSize)}</span>
                </>
              )}
              <span className="fe-wb-detail-meta-sep" aria-hidden>
                ·
              </span>
              <span>{t('metaVersion', { version: form.currentVersion })}</span>
            </p>
          </div>
          <Link
            href={`/admin/form-engine/editor/${encodeURIComponent(editorKey)}`}
            className="p-button p-component fe-wb-detail-open"
          >
            <span className="p-button-icon p-button-icon-left pi pi-pencil" aria-hidden />
            <span className="p-button-label">{t('openInEditor')}</span>
          </Link>
        </div>
      </Card>

      {/* 2 — Pipeline + detected metadata card */}
      <Card className="fe-wb-pipeline-card">
        <h3 className="fe-wb-pipeline-heading">{tPipe('title')}</h3>
        <IngestPipeline status={pipelineStatus} />
        {progress && !progress.error && (
          <div className="fe-wb-pipeline-progress" role="status">
            <span className="fe-wb-pipeline-stage">
              {tPipe(`stage.${progress.stage}`)}
            </span>
            <ProgressBar value={progress.progress} showValue={false} />
          </div>
        )}
        {progress?.error && (
          <p className="fe-wb-pipeline-error" role="alert">
            {t('analyzeFailed', { error: progress.error })}
          </p>
        )}
        <dl className="fe-wb-detected">
          <dt>{tPipe('detectedType')}</dt>
          <dd>{form.detectedType ?? t('notDetected')}</dd>
          <dt>{tPipe('detectedLanguages')}</dt>
          <dd>
            {detectedLanguages.length > 0 ? (
              <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                {detectedLanguages.map((code) => (
                  <Flag key={code} code={code} height={16} />
                ))}
              </span>
            ) : (
              t('notDetected')
            )}
          </dd>
          <dt>{tPipe('confidence')}</dt>
          <dd>{confidence}</dd>
          <dt>{tPipe('fieldCount')}</dt>
          <dd>{tPipe('fields', { count: form.fieldCount })}</dd>
        </dl>
      </Card>

      {/* 3 — Re-analyze card (soft accent→pink gradient) */}
      <div className="fe-wb-reanalyze">
        <div className="fe-wb-reanalyze-tile" aria-hidden>
          <i className="pi pi-sparkles" />
        </div>
        <div className="fe-wb-reanalyze-main">
          <h3 className="fe-wb-reanalyze-heading">{t('reanalyzeHeading')}</h3>
          <p className="fe-wb-reanalyze-desc">{t('reanalyzeDescription')}</p>
        </div>
        <Button
          className="fe-wb-reanalyze-btn"
          icon="pi pi-refresh"
          label={isAnalyzing ? t('reanalyzeBusy') : t('reanalyzeButton')}
          onClick={handleReanalyze}
          loading={analyze.isPending}
          disabled={isAnalyzing}
        />
      </div>
    </div>
  );
}
