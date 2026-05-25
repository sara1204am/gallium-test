'use client';

// Form Engine — Workbench detail panel (spec §5, right column).
//
// Shown when a form is selected. Header (title + StatusBadge) + meta line
// (uid · filename · size · v{version}) + an "Open in editor" link, then the
// `IngestPipeline` (5-step tracker primitive) with the AI-detected metadata
// (document type / languages / confidence / field count), and finally a
// "Re-run AI analysis" card.
//
// The editor link resolves by `uid` (the stable identity) when present, falling
// back to `id` only when a form has no uid yet. The "Re-analyze" action is AI
// (Phase 8) — rendered but DISABLED until the analyze pipeline returns.

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import type { WorkbenchForm } from '@ga10/shared';
import { StatusBadge } from '../ui/StatusBadge';
import { IngestPipeline } from '../ui/IngestPipeline';

export interface WorkbenchDetailProps {
  form: WorkbenchForm;
}

/** Human-readable byte size (e.g. `93.0 KB`). */
function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** i;
  return `${i === 0 ? value : value.toFixed(1)} ${units[i]}`;
}

export function WorkbenchDetail({ form }: WorkbenchDetailProps) {
  const t = useTranslations('formEngine.workbench');
  const tPipe = useTranslations('formEngine.pipeline');

  // Editor link keys off the stable uid; fall back to the row id when absent.
  const editorKey = form.uid ?? form.id;
  const languages = (form.detectedLanguages ?? []).join(', ').toUpperCase();
  const confidence =
    form.confidence != null ? `${Math.round(form.confidence * 100)}%` : t('notDetected');

  return (
    <div className="fe-wb-detail">
      <div className="fe-wb-detail-head">
        <div>
          <div className="fe-wb-detail-title-row">
            <h2 className="fe-wb-detail-title">{form.title}</h2>
            <StatusBadge status={form.status} />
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
          className="p-button p-component"
        >
          <span className="p-button-icon p-button-icon-left pi pi-pencil" aria-hidden />
          <span className="p-button-label">{t('openInEditor')}</span>
        </Link>
      </div>

      <div className="fe-wb-pipeline-card">
        <h3 className="fe-wb-pipeline-heading">{tPipe('title')}</h3>
        <IngestPipeline status={form.status} />
        <dl className="fe-wb-detected">
          <dt>{tPipe('detectedType')}</dt>
          <dd>{form.detectedType ?? t('notDetected')}</dd>
          <dt>{tPipe('detectedLanguages')}</dt>
          <dd>{languages || t('notDetected')}</dd>
          <dt>{tPipe('confidence')}</dt>
          <dd>{confidence}</dd>
          <dt>{tPipe('fieldCount')}</dt>
          <dd>{tPipe('fields', { count: form.fieldCount })}</dd>
        </dl>
      </div>

      <div className="fe-wb-reanalyze">
        <div className="fe-wb-reanalyze-main">
          <h3 className="fe-wb-reanalyze-heading">{t('reanalyzeHeading')}</h3>
          <p className="fe-wb-reanalyze-desc">{t('reanalyzeDescription')}</p>
        </div>
        {/* TODO(form-redesign Phase 8): AI analyze — wire to the analyze job. */}
        <Button
          icon="pi pi-sparkles"
          label={t('reanalyzeButton')}
          disabled
        />
      </div>
    </div>
  );
}
