'use client';

// Form Engine — workbench detail pane.
//
// The right-hand detail of the workbench master-detail. For a selected form it
// shows: header (title / status), the ingest pipeline, the AI-analyze trigger,
// and a link into the visual editor (FE-5 route). The deep field-editing UI
// itself lives in FE-5; this pane is the workbench-side summary + entry point.

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { WorkbenchForm } from '@ga10/shared';
import { AnalyzeTrigger } from '../upload/AnalyzeTrigger';
import { FormStatusBadge } from './FormStatusBadge';
import { IngestPipeline } from './IngestPipeline';

interface WorkbenchDetailProps {
  form: WorkbenchForm;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1_048_576).toFixed(1)} MB`;
}

export function WorkbenchDetail({ form }: WorkbenchDetailProps) {
  const t = useTranslations('formEngine.workbench');
  const canEdit = form.status === 'ready' || form.status === 'approved';

  return (
    <section data-testid="fe-workbench-detail" style={styles.wrap}>
      <header style={styles.header}>
        <div style={{ minWidth: 0 }}>
          <div style={styles.titleRow}>
            <h2 style={styles.title}>{form.title}</h2>
            <FormStatusBadge status={form.status} />
          </div>
          <p style={styles.meta}>
            <code style={styles.code}>{form.formId}</code>
            {form.uid && <code style={styles.code}>{form.uid}</code>}
            <span>·</span>
            <span>{form.fileName}</span>
            <span>·</span>
            <span>{formatBytes(form.fileSize)}</span>
            <span>·</span>
            <span>
              {t('versionLabel', { version: form.currentVersion })}
            </span>
          </p>
        </div>
        {/* Opens the visual schema editor at admin/form-engine/editor/[formUid]. */}
        <Link
          href={`/admin/form-engine/editor/${encodeURIComponent(form.uid ?? form.id)}`}
          aria-disabled={!canEdit}
          tabIndex={canEdit ? 0 : -1}
          style={{
            ...styles.editBtn,
            ...(canEdit ? {} : styles.editBtnDisabled),
          }}
        >
          <i className="pi pi-pencil" /> {t('openEditor')}
        </Link>
      </header>

      <IngestPipeline form={form} />

      <AnalyzeTrigger form={form} />

      {form.note && (
        <div style={styles.noteBox}>
          <span style={styles.noteLabel}>{t('noteLabel')}</span>
          <p style={styles.noteText}>{form.note}</p>
        </div>
      )}

      {form.reviewerApproved && (
        <p style={styles.reviewer}>
          <i className="pi pi-verified" />{' '}
          {t('reviewerApproved', {
            by: form.reviewerApprovedBy ?? '—',
          })}
        </p>
      )}
    </section>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 },
  header: {
    display: 'flex',
    gap: 12,
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  titleRow: { display: 'flex', alignItems: 'center', gap: 10 },
  title: { margin: 0, fontSize: 18, fontWeight: 600 },
  meta: {
    margin: '4px 0 0',
    fontSize: 12,
    color: 'var(--color-muted)',
    display: 'flex',
    gap: 6,
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  code: { fontSize: 11 },
  editBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '8px 14px',
    fontSize: 13,
    fontWeight: 500,
    textDecoration: 'none',
    whiteSpace: 'nowrap',
    flexShrink: 0,
  },
  editBtnDisabled: { opacity: 0.5, pointerEvents: 'none' },
  noteBox: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 12,
  },
  noteLabel: {
    fontSize: 11,
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: 'var(--color-muted)',
  },
  noteText: { margin: '4px 0 0', fontSize: 13 },
  reviewer: {
    margin: 0,
    fontSize: 13,
    color: 'var(--color-success, #16a34a)',
  },
};
