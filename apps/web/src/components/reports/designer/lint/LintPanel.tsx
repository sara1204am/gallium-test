'use client';
// Pre-publish lint panel (#3): lists the issues from `lintCanvas` and lets the
// user jump to the offending element (selects its page + element). Presentational
// — the geometry/binding logic lives in `@ga10/shared` `lintCanvas`.
import { useTranslations } from 'next-intl';
import type { LintIssue, LintResult } from '@ga10/shared';

interface LintPanelProps {
  result: LintResult;
  onSelectIssue: (issue: LintIssue) => void;
  onClose: () => void;
}

type LintT = ReturnType<typeof useTranslations>;

function messageFor(issue: LintIssue, t: LintT): string {
  switch (issue.code) {
    case 'element-out-of-page':
      return t('codeOutOfPage', { page: issue.pageNumber ?? 1 });
    case 'element-overflow':
      return t('codeOverflow', { page: issue.pageNumber ?? 1 });
    case 'element-outside-margin':
      return t('codeOutsideMargin', { page: issue.pageNumber ?? 1 });
    case 'empty-value':
      return t('codeEmptyValue');
    case 'missing-datasource':
      return t('codeMissingDatasource');
    case 'broken-datasource':
      return issue.datasourceName
        ? t('codeDatasourceMisconfigured', { name: issue.datasourceName })
        : t('codeBrokenDatasource');
    case 'empty-datasource':
      return t('codeEmptyDatasource', { name: issue.datasourceName ?? '' });
    case 'missing-binding':
      return t('codeMissingBinding');
    case 'empty-table':
      return t('codeEmptyTable');
    case 'empty-pivot':
      return t('codeEmptyPivot');
    default:
      return issue.message;
  }
}

export function LintPanel({ result, onSelectIssue, onClose }: LintPanelProps) {
  const t = useTranslations('reports.designer.workspace.lint');

  return (
    <div
      role="dialog"
      aria-label={t('title')}
      style={{
        position: 'absolute',
        bottom: 56,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 40,
        width: 340,
        maxHeight: '60%',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--color-surface, #ffffff)',
        border: '1px solid var(--color-border, #e5e7eb)',
        borderRadius: 12,
        boxShadow: '0 12px 32px rgba(0,0,0,0.16)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 12px',
          borderBottom: '1px solid var(--color-border, #e5e7eb)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
          <span>{t('title')}</span>
          {result.errorCount > 0 && (
            <span style={chipStyle('#dc2626')}>
              {result.errorCount} {t('errors')}
            </span>
          )}
          {result.warningCount > 0 && (
            <span style={chipStyle('#d97706')}>
              {result.warningCount} {t('warnings')}
            </span>
          )}
        </div>
        <button
          type="button"
          aria-label={t('close')}
          onClick={onClose}
          style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 2 }}
        >
          <i className="pi pi-times" style={{ fontSize: 12 }} />
        </button>
      </div>

      <ul style={{ listStyle: 'none', margin: 0, padding: 4, overflowY: 'auto' }}>
        {result.issues.map((issue, i) => {
          const isError = issue.severity === 'error';
          const color = isError ? 'var(--color-danger, #dc2626)' : 'var(--color-warning, #d97706)';
          return (
            <li key={`${issue.code}-${issue.elementId ?? issue.datasourceId ?? i}`}>
              <button
                type="button"
                onClick={() => onSelectIssue(issue)}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  width: '100%',
                  textAlign: 'left',
                  border: 'none',
                  background: 'none',
                  cursor: issue.elementId || issue.pageId ? 'pointer' : 'default',
                  padding: '8px 8px',
                  borderRadius: 8,
                  fontSize: 12.5,
                  lineHeight: 1.4,
                }}
                className="ga10-lint-row"
              >
                <i
                  className={`pi ${isError ? 'pi-times-circle' : 'pi-exclamation-triangle'}`}
                  style={{ color, fontSize: 13, marginTop: 1, flexShrink: 0 }}
                />
                <span style={{ color: 'var(--color-fg, #111827)' }}>{messageFor(issue, t)}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <style>{`.ga10-lint-row:hover { background: var(--color-surface-hover, #f3f4f6); }`}</style>
    </div>
  );
}

function chipStyle(color: string): React.CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    background: `${color}1a`,
    color,
    fontSize: 10.5,
    fontWeight: 700,
    padding: '1px 7px',
    borderRadius: 20,
  };
}
