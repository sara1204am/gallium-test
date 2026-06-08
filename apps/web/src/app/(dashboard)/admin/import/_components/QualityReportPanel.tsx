'use client';

import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import type { DataImportQualityReport } from '@ga10/shared/schemas/import-registry';

export interface QualityReportPanelProps {
  report: DataImportQualityReport | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export function QualityReportPanel({ report, loading, error, onRefresh }: QualityReportPanelProps) {
  const t = useTranslations('dashboardPages.adminImport');

  return (
    <div
      className="flex flex-col gap-3"
      style={{
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius)',
        background: 'var(--color-bg)',
        padding: '14px 16px',
      }}
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2" style={{ fontSize: 14, fontWeight: 600 }}>
          <i className="pi pi-sparkles" style={{ color: 'var(--color-primary)' }} />
          {t('quality.title')}
        </span>
        <Button
          type="button"
          label={report ? t('quality.regenerate') : t('quality.generate')}
          icon="pi pi-refresh"
          size="small"
          outlined
          loading={loading}
          onClick={onRefresh}
        />
      </div>
      {error && <p style={{ color: 'var(--color-danger, #dc2626)', fontSize: 13, margin: 0 }}>{error}</p>}
      {!report && !loading && !error && (
        <p style={{ color: 'var(--color-muted)', fontSize: 13, margin: 0 }}>{t('quality.empty')}</p>
      )}
      {report && (
        <>
          {report.summary && <p style={{ fontSize: 13, margin: 0 }}>{report.summary}</p>}
          {Object.keys(report.completeness).length > 0 && (
            <div className="flex flex-col gap-1">
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-muted)' }}>
                {t('quality.completeness')}
              </span>
              <div className="flex flex-wrap gap-2">
                {Object.entries(report.completeness).map(([field, pct]) => (
                  <span
                    key={field}
                    className="flex items-center gap-1"
                    style={{
                      fontSize: 11,
                      padding: '2px 8px',
                      borderRadius: 10,
                      background:
                        pct >= 90 ? '#d1fae5' : pct >= 60 ? '#fef3c7' : '#fee2e2',
                      color: pct >= 90 ? '#065f46' : pct >= 60 ? '#92400e' : '#991b1b',
                    }}
                  >
                    <strong>{field}</strong>: {pct}%
                  </span>
                ))}
              </div>
            </div>
          )}
          {report.anomalies.length > 0 && (
            <div className="flex flex-col gap-1">
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-muted)' }}>
                {t('quality.anomaliesTitle', { count: report.anomalies.length })}
              </span>
              {report.anomalies.slice(0, 5).map((a, i) => (
                <div
                  key={`${a.field}-${a.type}-${i}`}
                  style={{ fontSize: 12, padding: '6px 8px', background: '#fef3c7', borderRadius: 4, color: '#92400e' }}
                >
                  <strong>{a.field}</strong> ({a.type}): {a.count} {t('quality.affected')}
                  {a.suggestion && <div style={{ marginTop: 2 }}>→ {a.suggestion}</div>}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
