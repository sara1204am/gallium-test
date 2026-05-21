'use client';

// Form Engine — ingest-pipeline view.
//
// A horizontal stage tracker for a workbench form's authoring lifecycle:
//   upload → AI analyze → ready (schema draft) → approved
//
// In the Casper Alpine tool this was a progress bar inside `fe-workbench.js`
// (`analyzeProgress` / `processStatus`). Here it is a reusable, declarative
// component driven by the form's `status` field, plus an optional live
// `confidence` / `detectedType` summary once the AI step completes.

import { useTranslations } from 'next-intl';
import type { WorkbenchForm, WorkbenchFormStatus } from '@ga10/shared';

interface IngestPipelineProps {
  form: Pick<
    WorkbenchForm,
    | 'status'
    | 'confidence'
    | 'detectedType'
    | 'detectedLanguages'
    | 'analyzeError'
    | 'fields'
  >;
}

/** Ordered lifecycle stages. `analyzing` is the active in-progress stage. */
const STAGES: WorkbenchFormStatus[] = [
  'uploaded',
  'analyzing',
  'analyzed',
  'ready',
  'approved',
];

function stageState(
  stage: WorkbenchFormStatus,
  current: WorkbenchFormStatus,
): 'done' | 'active' | 'pending' {
  const a = STAGES.indexOf(stage);
  const b = STAGES.indexOf(current);
  if (a < b) return 'done';
  if (a === b) return 'active';
  return 'pending';
}

export function IngestPipeline({ form }: IngestPipelineProps) {
  const t = useTranslations('formEngine.pipeline');
  const tStatus = useTranslations('formEngine.status');
  const failed = form.analyzeError != null && form.analyzeError !== '';
  const fieldCount = form.fields?.length ?? 0;

  return (
    <section
      data-testid="fe-ingest-pipeline"
      aria-label={t('ariaLabel')}
      style={{
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius)',
        padding: 16,
      }}
    >
      <h3 style={styles.heading}>{t('title')}</h3>

      <ol style={styles.track}>
        {STAGES.map((stage, i) => {
          const state = stageState(stage, form.status);
          return (
            <li key={stage} style={styles.stageItem}>
              <div
                data-testid={`fe-pipeline-stage-${stage}`}
                data-state={state}
                style={{
                  ...styles.dot,
                  background:
                    state === 'pending'
                      ? 'var(--color-bg)'
                      : 'var(--color-primary)',
                  borderColor:
                    state === 'pending'
                      ? 'var(--color-border)'
                      : 'var(--color-primary)',
                  color:
                    state === 'pending'
                      ? 'var(--color-muted)'
                      : 'var(--color-primary-fg)',
                }}
              >
                {state === 'done' ? (
                  <i className="pi pi-check" style={{ fontSize: 11 }} />
                ) : (
                  i + 1
                )}
              </div>
              <span
                style={{
                  ...styles.stageLabel,
                  color:
                    state === 'pending'
                      ? 'var(--color-muted)'
                      : 'var(--color-text, inherit)',
                  fontWeight: state === 'active' ? 700 : 500,
                }}
              >
                {tStatus(stage)}
              </span>
              {i < STAGES.length - 1 && (
                <span
                  aria-hidden
                  style={{
                    ...styles.connector,
                    background:
                      state === 'done'
                        ? 'var(--color-primary)'
                        : 'var(--color-border)',
                  }}
                />
              )}
            </li>
          );
        })}
      </ol>

      {failed ? (
        <p data-testid="fe-pipeline-error" style={styles.error}>
          <i className="pi pi-exclamation-triangle" />{' '}
          {t('analyzeFailed', { detail: form.analyzeError ?? '' })}
        </p>
      ) : form.status === 'analyzing' ? (
        <p style={styles.muted}>{t('analyzingHint')}</p>
      ) : form.status === 'uploaded' ? (
        <p style={styles.muted}>{t('uploadedHint')}</p>
      ) : (
        <dl style={styles.summary}>
          <div style={styles.summaryRow}>
            <dt style={styles.dt}>{t('detectedType')}</dt>
            <dd style={styles.dd}>{form.detectedType ?? '—'}</dd>
          </div>
          <div style={styles.summaryRow}>
            <dt style={styles.dt}>{t('detectedLanguages')}</dt>
            <dd style={styles.dd}>
              {form.detectedLanguages?.length
                ? form.detectedLanguages.join(', ')
                : '—'}
            </dd>
          </div>
          <div style={styles.summaryRow}>
            <dt style={styles.dt}>{t('confidence')}</dt>
            <dd style={styles.dd}>
              {form.confidence != null
                ? `${Math.round(form.confidence * 100)}%`
                : '—'}
            </dd>
          </div>
          <div style={styles.summaryRow}>
            <dt style={styles.dt}>{t('fieldCount')}</dt>
            <dd style={styles.dd}>{t('fields', { count: fieldCount })}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}

const styles: Record<string, React.CSSProperties> = {
  heading: {
    margin: '0 0 14px',
    fontSize: 12,
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: 'var(--color-muted)',
  },
  track: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
    display: 'flex',
    alignItems: 'flex-start',
  },
  stageItem: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    flex: 1,
    gap: 6,
  },
  dot: {
    width: 26,
    height: 26,
    borderRadius: '50%',
    border: '2px solid',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 12,
    fontWeight: 700,
    zIndex: 1,
  },
  stageLabel: { fontSize: 11, textAlign: 'center' },
  connector: {
    position: 'absolute',
    top: 12,
    insetInlineStart: '50%',
    width: '100%',
    height: 2,
  },
  summary: { margin: '14px 0 0', display: 'grid', gap: 6 },
  summaryRow: { display: 'flex', gap: 8, fontSize: 13 },
  dt: { margin: 0, color: 'var(--color-muted)', minWidth: 140 },
  dd: { margin: 0, fontWeight: 500 },
  muted: { margin: '14px 0 0', fontSize: 13, color: 'var(--color-muted)' },
  error: {
    margin: '14px 0 0',
    fontSize: 13,
    color: 'var(--color-danger, #dc2626)',
  },
};
