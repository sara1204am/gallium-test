'use client';

// Form Engine — AI-analyze trigger.
//
// The control that kicks off the heavy document → schema AI job (FE-7
// `form-engine-analyze` worker job, prompt P-FE-1) for an uploaded workbench
// form. Casper ran this inline (`fe-workbench.js analyzeSingleForm`); here it
// enqueues a BullMQ job and the workbench polls the form status.
//
// Only available while the form is `uploaded` (queue analysis) or `ready`
// (re-analyze). While `analyzing` the button is disabled and shows progress.

import { useTranslations } from 'next-intl';
import type { WorkbenchForm } from '@ga10/shared';
import { useAnalyzeWorkbenchForm } from '../hooks/useFormEngine';

interface AnalyzeTriggerProps {
  form: Pick<WorkbenchForm, 'id' | 'status' | 'fileName' | 'analyzeError'>;
}

export function AnalyzeTrigger({ form }: AnalyzeTriggerProps) {
  const t = useTranslations('formEngine.analyze');
  const analyze = useAnalyzeWorkbenchForm();

  const isAnalyzing = form.status === 'analyzing';
  const canTrigger = form.status === 'uploaded' || form.status === 'ready';
  const isReanalyze = form.status === 'ready' || form.status === 'approved';

  return (
    <div data-testid="fe-analyze-trigger" style={styles.wrap}>
      <div style={styles.copy}>
        <p style={styles.title}>
          {isReanalyze ? t('reanalyzeTitle') : t('analyzeTitle')}
        </p>
        <p style={styles.hint}>
          {isAnalyzing ? t('inProgress') : t('hint', { file: form.fileName })}
        </p>
        {form.analyzeError && !isAnalyzing && (
          <p style={styles.error}>
            <i className="pi pi-exclamation-triangle" />{' '}
            {t('lastError', { detail: form.analyzeError })}
          </p>
        )}
        {analyze.isError && (
          <p style={styles.error}>
            <i className="pi pi-exclamation-triangle" />{' '}
            {t('triggerFailed', {
              detail: (analyze.error as Error).message,
            })}
          </p>
        )}
        {analyze.isSuccess && !isAnalyzing && (
          <p style={styles.queued}>
            <i className="pi pi-check-circle" /> {t('queued')}
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={() => analyze.mutate(form.id)}
        disabled={!canTrigger || analyze.isPending || isAnalyzing}
        style={{
          ...styles.btn,
          ...(canTrigger && !isAnalyzing ? {} : styles.btnDisabled),
        }}
      >
        {isAnalyzing || analyze.isPending ? (
          <>
            <i className="pi pi-spin pi-spinner" /> {t('working')}
          </>
        ) : (
          <>
            <i className="pi pi-sparkles" />{' '}
            {isReanalyze ? t('reanalyzeButton') : t('analyzeButton')}
          </>
        )}
      </button>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: {
    display: 'flex',
    alignItems: 'center',
    gap: 14,
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 14,
    background:
      'color-mix(in srgb, var(--color-primary) 4%, var(--color-bg))',
  },
  copy: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 },
  title: { margin: 0, fontSize: 14, fontWeight: 600 },
  hint: { margin: 0, fontSize: 12, color: 'var(--color-muted)' },
  error: {
    margin: '2px 0 0',
    fontSize: 12,
    color: 'var(--color-danger, #dc2626)',
  },
  queued: {
    margin: '2px 0 0',
    fontSize: 12,
    color: 'var(--color-success, #16a34a)',
  },
  btn: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '9px 16px',
    fontSize: 13,
    fontWeight: 500,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    flexShrink: 0,
  },
  btnDisabled: { opacity: 0.5, cursor: 'not-allowed' },
};
