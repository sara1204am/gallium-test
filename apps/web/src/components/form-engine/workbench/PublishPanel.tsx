'use client';

// Form Engine — publish panel.
//
// The project-level "Publish to runtime" control on the dashboard. Publishing
// builds the active component's package and applies it, in-process and in one
// transaction, to the runtime tables (`form_definition`, catalogs,
// `translation`) — PLAN §5. The applied forms then render in
// `Ga10FormsRenderer`.
//
// `publish` is the consequential `form-engine`/`publish` action (SD-1), so the
// panel gates it behind an explicit in-panel confirmation step before the
// `POST /api/form-engine/publish` call.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/client';
import { usePublishPackage } from '../hooks/useFormEngine';

export function PublishPanel() {
  const t = useTranslations('formEngine.publish');
  const [confirming, setConfirming] = useState(false);
  const publish = usePublishPackage();
  const result = publish.data;

  function onConfirm() {
    setConfirming(false);
    publish.mutate();
  }

  const errorMessage = publish.isError
    ? publish.error instanceof ApiError
      ? t('error', { code: publish.error.code })
      : t('errorGeneric')
    : null;

  return (
    <section data-testid="fe-publish-panel" style={styles.panel}>
      <div style={styles.head}>
        <div style={{ minWidth: 0 }}>
          <h3 style={styles.title}>{t('title')}</h3>
          <p style={styles.desc}>{t('description')}</p>
        </div>
        {!confirming && (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={publish.isPending}
            style={{
              ...styles.publishBtn,
              ...(publish.isPending ? styles.publishBtnDisabled : {}),
            }}
          >
            <i
              className={
                publish.isPending
                  ? 'pi pi-spin pi-spinner'
                  : 'pi pi-cloud-upload'
              }
            />{' '}
            {publish.isPending ? t('publishing') : t('publishButton')}
          </button>
        )}
      </div>

      {confirming && (
        <div data-testid="fe-publish-confirm" style={styles.confirmBox}>
          <p style={styles.confirmText}>
            <i className="pi pi-exclamation-triangle" /> {t('confirmBody')}
          </p>
          <div style={styles.confirmActions}>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              style={styles.cancelBtn}
            >
              {t('cancel')}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              style={styles.confirmBtn}
            >
              {t('confirmButton')}
            </button>
          </div>
        </div>
      )}

      {errorMessage && (
        <div role="alert" style={styles.error}>
          <strong>{t('errorTitle')}</strong>
          <span>{errorMessage}</span>
        </div>
      )}

      {publish.isSuccess && result && (
        <div data-testid="fe-publish-result" style={styles.result}>
          <p style={styles.resultTitle}>
            <i className="pi pi-check-circle" /> {t('successTitle')}
          </p>
          <p style={styles.resultMeta}>
            {t('packageVersion', { version: result.packageVersion })}
          </p>
          <dl style={styles.stats}>
            {(
              [
                ['labelForms', result.formsApplied],
                ['labelServices', result.servicesApplied],
                ['labelCatalogs', result.catalogsApplied],
                ['labelTranslations', result.translationsWritten],
                ['labelRenames', result.renames.length],
              ] as const
            ).map(([labelKey, value]) => (
              <div key={labelKey} style={styles.stat}>
                <dt style={styles.statLabel}>{t(labelKey)}</dt>
                <dd style={styles.statValue}>{value}</dd>
              </div>
            ))}
          </dl>

          {result.warnings?.duplicateFormIds &&
            result.warnings.duplicateFormIds.length > 0 && (
              <div style={styles.warn}>
                <strong>{t('warningsTitle')}</strong>
                <ul style={styles.warnList}>
                  {result.warnings.duplicateFormIds.map((id) => (
                    <li key={id}>{id}</li>
                  ))}
                </ul>
              </div>
            )}

          {result.expressionIssues.length > 0 && (
            <details style={styles.issues}>
              <summary style={styles.issuesSummary}>
                {t('expressionIssues', {
                  count: result.expressionIssues.length,
                })}
              </summary>
              <ul style={styles.issueList}>
                {result.expressionIssues.map((issue) => (
                  <li
                    key={`${issue.formUid}-${issue.fieldKey}-${issue.kind}`}
                    style={styles.issueItem}
                  >
                    <code style={styles.issueField}>{issue.fieldKey}</code>{' '}
                    {issue.message}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}

const styles: Record<string, React.CSSProperties> = {
  panel: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 18,
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
  },
  head: {
    display: 'flex',
    gap: 12,
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
  },
  title: { margin: 0, fontSize: 16, fontWeight: 600 },
  desc: {
    margin: '4px 0 0',
    fontSize: 13,
    color: 'var(--color-muted)',
    maxWidth: 560,
  },
  publishBtn: {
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
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    flexShrink: 0,
  },
  publishBtnDisabled: { opacity: 0.6, cursor: 'progress' },
  confirmBox: {
    border: '1px solid color-mix(in srgb, var(--color-primary) 35%, transparent)',
    background: 'color-mix(in srgb, var(--color-primary) 6%, transparent)',
    borderRadius: 'var(--radius)',
    padding: 12,
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  },
  confirmText: { margin: 0, fontSize: 13 },
  confirmActions: { display: 'flex', gap: 8, justifyContent: 'flex-end' },
  cancelBtn: {
    background: 'transparent',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '7px 14px',
    fontSize: 13,
    cursor: 'pointer',
  },
  confirmBtn: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '7px 14px',
    fontSize: 13,
    fontWeight: 500,
    cursor: 'pointer',
  },
  error: {
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    color: 'var(--color-danger, #dc2626)',
    fontSize: 13,
    background:
      'color-mix(in srgb, var(--color-danger, #dc2626) 8%, transparent)',
    border:
      '1px solid color-mix(in srgb, var(--color-danger, #dc2626) 30%, transparent)',
    borderRadius: 'var(--radius)',
    padding: '8px 10px',
  },
  result: {
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    borderTop: '1px solid var(--color-border)',
    paddingTop: 12,
  },
  resultTitle: {
    margin: 0,
    fontSize: 14,
    fontWeight: 600,
    color: 'var(--color-success, #16a34a)',
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  resultMeta: { margin: 0, fontSize: 12, color: 'var(--color-muted)' },
  stats: {
    margin: 0,
    display: 'grid',
    gap: 12,
    gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
  },
  stat: { margin: 0 },
  statLabel: {
    margin: 0,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: 'var(--color-muted)',
  },
  statValue: { margin: '2px 0 0', fontSize: 18, fontWeight: 600 },
  warn: {
    fontSize: 12,
    color: 'var(--color-danger, #dc2626)',
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  },
  warnList: { margin: '2px 0 0', paddingInlineStart: 18 },
  issues: { fontSize: 12 },
  issuesSummary: {
    cursor: 'pointer',
    fontWeight: 600,
    color: 'var(--color-muted)',
  },
  issueList: {
    margin: '6px 0 0',
    paddingInlineStart: 18,
    display: 'flex',
    flexDirection: 'column',
    gap: 3,
  },
  issueItem: { fontSize: 12, color: 'var(--color-muted)' },
  issueField: { fontSize: 11 },
};
