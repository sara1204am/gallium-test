'use client';

import { useState } from 'react';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import type { DataImportErrorExplanation } from '@ga10/shared/schemas/import-registry';

export interface ImportErrorPanelProps {
  explanation: DataImportErrorExplanation | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export function ImportErrorPanel({ explanation, loading, error, onRefresh }: ImportErrorPanelProps) {
  const t = useTranslations('dashboardPages.adminImport');
  const [open, setOpen] = useState(true);

  return (
    <div
      style={{
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius)',
        background: 'var(--color-bg)',
        overflow: 'hidden',
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between"
        style={{
          padding: '10px 14px',
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
          fontSize: 14,
          fontWeight: 600,
        }}
      >
        <span className="flex items-center gap-2">
          <i className="pi pi-exclamation-triangle" style={{ color: 'var(--color-danger, #dc2626)' }} />
          {t('errors.title')}
          {explanation && (
            <span style={{ color: 'var(--color-muted)', fontWeight: 400, fontSize: 12 }}>
              {t('errors.patternCount', { count: explanation.explanations.length })}
            </span>
          )}
        </span>
        <span className="flex items-center gap-2">
          <Button
            type="button"
            icon="pi pi-refresh"
            size="small"
            text
            onClick={(e) => {
              e.stopPropagation();
              onRefresh();
            }}
            loading={loading}
            tooltip={t('errors.refresh')}
          />
          <i className={`pi ${open ? 'pi-chevron-up' : 'pi-chevron-down'}`} />
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-3" style={{ padding: '0 14px 14px' }}>
          {error && <p style={{ color: 'var(--color-danger, #dc2626)', fontSize: 13, margin: 0 }}>{error}</p>}
          {!explanation && !loading && !error && (
            <p style={{ color: 'var(--color-muted)', fontSize: 13, margin: 0 }}>{t('errors.empty')}</p>
          )}
          {explanation?.overallSummary && (
            <p style={{ fontSize: 13, margin: 0 }}>{explanation.overallSummary}</p>
          )}
          {explanation?.explanations.map((ex, i) => (
            <div
              key={`${ex.pattern}-${i}`}
              style={{
                background: 'var(--color-muted-bg, #f9fafb)',
                border: '1px solid var(--color-border)',
                borderRadius: 6,
                padding: '10px 12px',
              }}
            >
              <div className="flex items-center gap-2" style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                <span>{ex.pattern}</span>
                <span style={{ color: 'var(--color-muted)', fontWeight: 400, fontSize: 12 }}>
                  {t('errors.affected', { count: ex.affectedRows })}
                </span>
              </div>
              {ex.examples.slice(0, 3).map((ex2, j) => (
                <div key={j} style={{ fontSize: 12, marginBottom: 4 }}>
                  <span style={{ color: 'var(--color-muted)' }}>{t('errors.row', { n: ex2.rowIndex + 1 })}</span>
                  {': '}
                  <code style={{ background: 'var(--color-bg, #fff)', padding: '0 4px', borderRadius: 3 }}>
                    {ex2.problematicValue || '—'}
                  </code>
                  {': '}
                  <span>{ex2.explanation}</span>
                  {ex2.suggestion && (
                    <span style={{ color: 'var(--color-primary)' }}> — {ex2.suggestion}</span>
                  )}
                </div>
              ))}
              {ex.fixableAutomatically && ex.fixSuggestion && (
                <div
                  style={{
                    marginTop: 6,
                    fontSize: 12,
                    padding: '6px 8px',
                    background: '#ecfdf5',
                    color: '#065f46',
                    borderRadius: 4,
                  }}
                >
                  <i className="pi pi-bolt" style={{ marginRight: 4 }} />
                  {t('errors.autoFixable', { fix: ex.fixSuggestion })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
