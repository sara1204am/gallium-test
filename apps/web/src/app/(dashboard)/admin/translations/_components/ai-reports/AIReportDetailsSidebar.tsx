'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { getAIReport, type AIReportRow } from '@/lib/api/translations';

export interface AIReportDetailsSidebarProps {
  reportId: string | null;
  onClose: () => void;
}

interface ResultsAsTable {
  rows: Array<Record<string, unknown>>;
  columns: string[];
}

function flatten(results: unknown): ResultsAsTable {
  if (!results || typeof results !== 'object') return { rows: [], columns: [] };
  const obj = results as Record<string, unknown>;
  // Common shapes: { issues: [...] }, { deviations: [...] }, { outliers: [...] }.
  const candidate =
    (Array.isArray(obj.issues) && obj.issues) ||
    (Array.isArray(obj.deviations) && obj.deviations) ||
    (Array.isArray(obj.outliers) && obj.outliers) ||
    null;
  if (!candidate) return { rows: [], columns: [] };
  const rows = candidate as Array<Record<string, unknown>>;
  const colSet = new Set<string>();
  for (const r of rows) {
    for (const k of Object.keys(r)) colSet.add(k);
  }
  return { rows, columns: [...colSet] };
}

export function AIReportDetailsSidebar({ reportId, onClose }: AIReportDetailsSidebarProps) {
  const t = useTranslations('translationManager.aiReports');
  const [report, setReport] = useState<AIReportRow | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!reportId) {
      setReport(null);
      return;
    }
    setLoading(true);
    void getAIReport(reportId)
      .then((r) => setReport(r))
      .catch(() => setReport(null))
      .finally(() => setLoading(false));
  }, [reportId]);

  const table = report ? flatten(report.results) : { rows: [], columns: [] };

  return (
    <AppDialog
      visible={reportId !== null}
      onHide={onClose}
      header={report?.checkType ?? t('reportFallback')}
      modal
      dismissableMask
      className="tm-root tm-modal-panel"
      style={{ width: 720, maxWidth: '95vw' }}
      contentStyle={{ height: '80vh', display: 'flex', flexDirection: 'column', padding: 16 }}
    >
      {loading && <div style={{ padding: 20 }}>{t('loading')}</div>}
      {!loading && report && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, height: '100%' }}>
          <div style={{ fontSize: 12, color: 'var(--tm-text-3)', marginTop: 2 }}>
            {t('ranAt', { at: new Date(report.ranAt).toLocaleString() })}
          </div>

          <section
            style={{
              background: 'var(--tm-bg)',
              borderRadius: 8,
              padding: 12,
              border: '1px solid var(--tm-border-light)',
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--tm-text-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>
              {t('summary')}
            </div>
            <pre
              style={{
                fontSize: 11,
                fontFamily: 'var(--tm-mono)',
                background: '#fff',
                padding: 8,
                borderRadius: 6,
                margin: 0,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                color: 'var(--tm-text-2)',
              }}
            >
              {JSON.stringify(report.summary, null, 2)}
            </pre>
          </section>

          {table.rows.length > 0 ? (
            <section style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--tm-text-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
                {t('findings', { count: table.rows.length })}
              </div>
              <div className="tm-hscroll" style={{ flex: 1, minHeight: 0, border: '1px solid var(--tm-border)', borderRadius: 8 }}>
                <DataTable
                  value={table.rows}
                  size="small"
                  scrollable
                  scrollHeight="flex"
                  emptyMessage={t('noFindings')}
                >
                  {table.columns.map((col) => (
                    <Column
                      key={col}
                      field={col}
                      header={col}
                      style={{ minWidth: 120 }}
                      body={(row: Record<string, unknown>) => {
                        const v = row[col];
                        if (v === null || v === undefined) return '—';
                        if (typeof v === 'object') return JSON.stringify(v);
                        return String(v);
                      }}
                    />
                  ))}
                </DataTable>
              </div>
            </section>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>{t('noStructuredFindings')}</div>
          )}
        </div>
      )}
    </AppDialog>
  );
}
