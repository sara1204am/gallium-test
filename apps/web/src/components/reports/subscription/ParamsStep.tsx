'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import { applyCalcColumns, type Datasource, type ParameterDef } from '@ga10/shared';
import { ParamControl } from './controls/ParamControl';
import { allParamsValid } from './param-controls';
import { buildPreviewRequest } from './preview-request';
import { getCsrfToken } from '@/lib/api/client';

type TestStatus = 'incomplete' | 'testing' | 'ok' | 'empty' | 'error' | 'noDatasource';

function PreviewRows({ rows, labelFor }: { rows: unknown[]; labelFor?: Record<string, string> }) {
  const sample = rows.slice(0, 5).filter((r): r is Record<string, unknown> => !!r && typeof r === 'object');
  const first = sample[0];
  if (!first) return null;
  const cols = Object.keys(first).slice(0, 6);
  // Show the human column label (e.g. for a calculated `_calc_…` field) instead of
  // the raw key, matching the designer/report header.
  const headerFor = (key: string) => labelFor?.[key] ?? key;
  return (
    <div className="overflow-x-auto">
      <table className="text-xs border-collapse">
        <thead>
          <tr>{cols.map((c) => <th key={c} className="border px-2 py-1 text-left text-[var(--color-muted)]">{headerFor(c)}</th>)}</tr>
        </thead>
        <tbody>
          {sample.map((row, i) => (
            <tr key={String(row.id ?? i)}>
              {cols.map((c) => <td key={c} className="border px-2 py-1">{String(row[c] ?? '')}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ParamsStep({
  datasource,
  params,
  values,
  onChange,
  onValidChange,
}: {
  datasource?: Datasource;
  params: ParameterDef[];
  values: Record<string, string>;
  onChange: (name: string, value: string) => void;
  onValidChange: (valid: boolean) => void; // pass a stable setState updater
}) {
  const t = useTranslations('reports.subscriptions.wizard');
  const [status, setStatus] = useState<TestStatus>('incomplete');
  const [rows, setRows] = useState<unknown[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const complete = allParamsValid(params, values);

  // Map column key → human label so the preview header shows "Margen" instead of
  // a raw `_calc_…` key (matches the designer/report).
  const labelFor: Record<string, string> = {};
  for (const c of datasource?.columns ?? []) {
    if (c && typeof c === 'object' && 'key' in c) {
      const col = c as { key: string; label?: string };
      labelFor[col.key] = col.label ?? col.key;
    }
  }

  const runTest = useCallback(async () => {
    if (!datasource) { setStatus('noDatasource'); return; }
    // Static data is embedded in the datasource — there is no query to run, so
    // preview the rows directly (with calculated columns applied) instead of
    // calling the preview endpoint, which is for queried sources.
    if (datasource.type === 'static') {
      const raw = datasource.data;
      const baseRows = Array.isArray(raw) ? raw as Record<string, unknown>[] : (raw ? [raw as Record<string, unknown>] : []);
      const r = applyCalcColumns(baseRows, datasource.columns);
      setRows(r);
      setStatus(r.length > 0 ? 'ok' : 'empty');
      return;
    }
    setStatus('testing');
    try {
      const csrf = getCsrfToken();
      const res = await fetch('/api/reports/datasources/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
        credentials: 'include',
        body: JSON.stringify(buildPreviewRequest(datasource, values)),
      });
      if (!res.ok) { setStatus('error'); return; }
      const data = (await res.json()) as { rows?: unknown[] };
      const r = data.rows ?? [];
      setRows(r);
      setStatus(r.length > 0 ? 'ok' : 'empty');
    } catch {
      setStatus('error');
    }
  }, [datasource, values]);

  // Auto-test (debounced) when params are complete; invalidate on edit.
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!complete) { setStatus('incomplete'); return; }
    setStatus('testing');
    timer.current = setTimeout(() => { void runTest(); }, 500);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [complete, runTest]);

  // Continue is only allowed after a fresh, successful test.
  useEffect(() => { onValidChange(status === 'ok'); }, [status, onValidChange]);

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        {params.length === 0 && <p className="text-xs text-[var(--color-faint)]">{t('noParamsHint')}</p>}
        {params.map((p) => (
          <div key={p.name} className="flex flex-col gap-1">
            <label className="text-xs text-[var(--color-muted)]">
              {p.label ?? p.name}{p.required && <span className="text-[var(--color-danger)]"> *</span>}
            </label>
            <ParamControl param={p} value={values[p.name] ?? ''} onChange={(v) => onChange(p.name, v)} />
          </div>
        ))}
      </div>

      <div className="rounded-md border border-[var(--color-border)] p-3 text-sm">
        {status === 'incomplete' && <p className="text-[var(--color-faint)]">{t('testIncomplete')}</p>}
        {status === 'testing' && (
          <p className="text-[var(--color-muted)]"><i className="pi pi-spin pi-spinner mr-2" />{t('testRunning')}</p>
        )}
        {status === 'ok' && (
          <div className="space-y-2">
            <p className="text-[var(--color-success)]"><i className="pi pi-check-circle mr-1" />{t('testOk', { count: rows.length })}</p>
            <PreviewRows rows={rows} labelFor={labelFor} />
            <Button label={t('testRetry')} text size="small" onClick={() => void runTest()} />
          </div>
        )}
        {status === 'empty' && <p className="text-[var(--color-warning)]">{t('testEmpty')}</p>}
        {status === 'noDatasource' && <p className="text-[var(--color-warning)]">{t('testNoDatasource')}</p>}
        {/* Only blame the parameters when there actually are some to check. */}
        {status === 'error' && <p className="text-[var(--color-danger)]">{t(params.length > 0 ? 'testErrorParams' : 'testError')}</p>}
      </div>
    </div>
  );
}
