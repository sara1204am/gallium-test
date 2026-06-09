'use client';

/**
 * ToneConsistencyDialog (FR-UX-16).
 *
 * Opened when an AI_CHECK_DONE notification for `kind === 'check-tone'`
 * arrives, with the matching `reportId`. Reads `translation_ai_report` via
 * `/api/translations/ai-reports/[id]` and renders a DataTable of outliers
 * with per-row Apply / Keep / Edit actions.
 */
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppDialog } from '@/components/ui/AppDialog';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import {
  aiCheckTone,
  getAIReport,
  getKey,
  listKeys,
  updateKey,
  type ApiKey,
} from '@/lib/api/translations';
import { Btn, Icon } from '../ui';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';

interface ToneSummary {
  predominantTone?: 'formal' | 'neutral' | 'informal';
  totalIssues?: number;
  confidence?: number;
}

interface ToneResults {
  outliers: Array<{ keyPath: string; detectedTone: string; suggestion: string }>;
}

export interface ToneConsistencyDialogProps {
  reportId: string | null;
  /** Inferred from `report.checkType` (`tone:<lang>`); falls back to query lookup. */
  lang?: string;
  onClose: () => void;
}

interface OutlierRow {
  keyPath: string;
  detectedTone: string;
  suggestion: string;
  currentValue: string;
  keyId: string | null;
}

export function ToneConsistencyDialog({ reportId, lang, onClose }: ToneConsistencyDialogProps) {
  const router = useRouter();
  const toastRef = useTranslationsToast();
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<ToneSummary>({});
  const [resolvedLang, setResolvedLang] = useState<string | null>(lang ?? null);
  const [rows, setRows] = useState<OutlierRow[]>([]);
  const [rerunning, setRerunning] = useState(false);
  const [applying, setApplying] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!reportId) return;
    setLoading(true);
    try {
      const report = await getAIReport(reportId);
      const detectedLang =
        report.checkType.startsWith('tone:') ? report.checkType.slice(5) : (lang ?? null);
      setResolvedLang(detectedLang);
      setSummary(report.summary as ToneSummary);
      const results = (report.results ?? {}) as ToneResults;
      const outliers = results.outliers ?? [];
      if (outliers.length === 0) {
        setRows([]);
      } else {
        // Resolve keyPath → keyId + current value for the lang.
        const keyMap = new Map<string, ApiKey>();
        try {
          const all = await listKeys({ pageSize: 1000 });
          for (const k of all.keys) keyMap.set(k.keyPath, k);
        } catch {
          // ignore — fall back to empty values.
        }
        const next: OutlierRow[] = outliers.map((o) => {
          const k = keyMap.get(o.keyPath);
          return {
            keyPath: o.keyPath,
            detectedTone: o.detectedTone,
            suggestion: o.suggestion,
            currentValue: (detectedLang && k?.values[detectedLang]?.value) || '',
            keyId: k?.id ?? null,
          };
        });
        setRows(next);
      }
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Failed to load tone report',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4000,
      });
    } finally {
      setLoading(false);
    }
  }, [reportId, lang, toastRef]);

  useEffect(() => {
    if (reportId) void load();
  }, [reportId, load]);

  const onApply = async (row: OutlierRow) => {
    if (!row.keyId || !resolvedLang) return;
    setApplying(row.keyPath);
    try {
      // PUT replaces values → fetch current row first.
      const existing = await getKey(row.keyId);
      const payloadValues: Record<string, { value: string }> = {};
      for (const [code, v] of Object.entries(existing.values)) {
        payloadValues[code] = { value: v.value };
      }
      payloadValues[resolvedLang] = { value: row.suggestion };
      await updateKey(row.keyId, { values: payloadValues });
      toastRef.current?.show({
        severity: 'success',
        summary: 'Suggestion applied',
        detail: row.keyPath,
        life: 2500,
      });
      // Drop the row locally so the table shrinks.
      setRows((rs) => rs.filter((r) => r.keyPath !== row.keyPath));
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Apply failed',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4000,
      });
    } finally {
      setApplying(null);
    }
  };

  const onEditManually = (row: OutlierRow) => {
    if (!row.keyId) return;
    onClose();
    router.push(`/admin/translations?edit=${row.keyId}`);
  };

  const onKeep = (row: OutlierRow) => {
    setRows((rs) => rs.filter((r) => r.keyPath !== row.keyPath));
  };

  const onReRun = async () => {
    if (!resolvedLang) return;
    setRerunning(true);
    try {
      await aiCheckTone(resolvedLang);
      toastRef.current?.show({
        severity: 'info',
        summary: 'Re-run enqueued',
        detail: `Tone check for ${resolvedLang} will refresh shortly.`,
        life: 3000,
      });
      onClose();
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Re-run failed',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4000,
      });
    } finally {
      setRerunning(false);
    }
  };

  return (
    <AppDialog
      visible={reportId !== null}
      onHide={onClose}
      modal
      dismissableMask
      header={`Tone consistency · ${resolvedLang ?? '—'}`}
      style={{ width: 'min(900px, 92vw)' }}
    >
      <div style={{ fontFamily: 'var(--tm-font)' }}>
        <header
          style={{
            background: 'var(--tm-bg)',
            border: '1px solid var(--tm-border-light)',
            borderRadius: 8,
            padding: '10px 14px',
            marginBottom: 12,
            fontSize: 13,
            color: 'var(--tm-text-2)',
          }}
        >
          {summary.predominantTone ? (
            <>
              Detected tone:{' '}
              <strong style={{ color: 'var(--tm-text)' }}>{summary.predominantTone}</strong>
              {typeof summary.confidence === 'number' && (
                <span style={{ color: 'var(--tm-text-3)', marginLeft: 6 }}>
                  ({Math.round((summary.confidence ?? 0) * 100)}%)
                </span>
              )}
              {typeof summary.totalIssues === 'number' && (
                <span style={{ marginLeft: 12, color: 'var(--tm-text-3)' }}>
                  · {summary.totalIssues} outlier{summary.totalIssues === 1 ? '' : 's'}
                </span>
              )}
            </>
          ) : (
            <span style={{ color: 'var(--tm-text-3)' }}>No summary available.</span>
          )}
        </header>

        <DataTable value={rows} loading={loading} emptyMessage="No outliers — translations are on tone.">
          <Column
            field="keyPath"
            header="Key"
            body={(row: OutlierRow) => (
              <span style={{ fontFamily: 'var(--tm-mono)', fontSize: 12 }}>{row.keyPath}</span>
            )}
          />
          <Column
            field="currentValue"
            header="Current value"
            body={(row: OutlierRow) => (
              <span style={{ fontSize: 12, color: 'var(--tm-text-2)' }}>
                {row.currentValue || <em style={{ color: 'var(--tm-text-3)' }}>(missing)</em>}
              </span>
            )}
          />
          <Column
            field="detectedTone"
            header="Detected tone"
            style={{ width: 120 }}
            body={(row: OutlierRow) => (
              <span
                title={row.suggestion}
                style={{
                  fontSize: 11,
                  background: '#fef3c7',
                  color: '#92400e',
                  padding: '2px 7px',
                  borderRadius: 99,
                  fontWeight: 600,
                }}
              >
                {row.detectedTone}
              </span>
            )}
          />
          <Column
            field="suggestion"
            header="Suggested fix"
            body={(row: OutlierRow) => (
              <span style={{ fontSize: 12, color: 'var(--tm-text-2)' }}>{row.suggestion}</span>
            )}
          />
          <Column
            header=""
            style={{ width: 280, textAlign: 'right' }}
            body={(row: OutlierRow) => (
              <span style={{ display: 'inline-flex', gap: 6 }}>
                <Btn
                  size="sm"
                  variant="primary"
                  icon="check"
                  loading={applying === row.keyPath}
                  disabled={!row.keyId}
                  onClick={() => void onApply(row)}
                >
                  Apply
                </Btn>
                <Btn size="sm" variant="ghost" onClick={() => onKeep(row)}>
                  Keep
                </Btn>
                <Btn
                  size="sm"
                  variant="outline"
                  icon="pencil"
                  disabled={!row.keyId}
                  onClick={() => onEditManually(row)}
                >
                  Edit
                </Btn>
              </span>
            )}
          />
        </DataTable>

        <footer style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
          <Btn variant="ghost" onClick={onClose}>
            Close
          </Btn>
          <Btn variant="outline" icon="refresh" loading={rerunning} onClick={() => void onReRun()}>
            Re-run analysis
          </Btn>
        </footer>
        {!resolvedLang && (
          <div style={{ marginTop: 10, fontSize: 11, color: 'var(--tm-text-3)' }}>
            <Icon name="info" size={11} color="currentColor" /> Could not infer target language from
            the report.
          </div>
        )}
      </div>
    </AppDialog>
  );
}
