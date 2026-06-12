'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import { applyCalcColumns, type Datasource, type ParameterDef } from '@ga10/shared';
import { ParamControl } from '../subscription/controls/ParamControl';
import { allParamsValid } from '../subscription/param-controls';
import { buildPreviewRequest } from '../subscription/preview-request';
import { getCsrfToken } from '@/lib/api/client';

type TestStatus = 'no-sample' | 'incomplete' | 'testing' | 'ok' | 'empty' | 'error';

function PreviewRows({ rows }: { rows: unknown[] }) {
  const sample = rows.slice(0, 5).filter((r): r is Record<string, unknown> => !!r && typeof r === 'object');
  const first = sample[0];
  if (!first) return null;
  const cols = Object.keys(first).slice(0, 6);
  return (
    <div className="overflow-x-auto">
      <table className="text-xs border-collapse">
        <thead><tr>{cols.map((c) => <th key={c} className="border px-2 py-1 text-left text-[var(--color-muted)]">{c}</th>)}</tr></thead>
        <tbody>
          {sample.map((row, i) => (
            <tr key={String(row.id ?? i)}>{cols.map((c) => <td key={c} className="border px-2 py-1">{String(row[c] ?? '')}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BroadcastParamsStep({
  datasource,
  params,
  bindingParamName,
  sampleId,
  values,
  onChange,
  onValidChange,
}: {
  datasource?: Datasource;
  params: ParameterDef[];
  bindingParamName?: string;
  sampleId?: string;          // a representative recipient's binding value
  values: Record<string, string>;
  onChange: (name: string, value: string) => void;
  onValidChange: (valid: boolean) => void;
}) {
  const t = useTranslations('reports.broadcasting.wizard');
  const shared = params.filter((p) => !p.perRecipient);
  const [status, setStatus] = useState<TestStatus>('incomplete');
  const [rows, setRows] = useState<unknown[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sharedComplete = allParamsValid(shared, values);

  const runTest = useCallback(async () => {
    if (!datasource) { setStatus('error'); return; }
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
    // For an entity report the sample recipient supplies the binding value.
    const previewParams = bindingParamName && sampleId ? { ...values, [bindingParamName]: sampleId } : { ...values };
    try {
      const csrf = getCsrfToken();
      const res = await fetch('/api/reports/datasources/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
        credentials: 'include',
        body: JSON.stringify(buildPreviewRequest(datasource, previewParams)),
      });
      if (!res.ok) { setStatus('error'); return; }
      const data = (await res.json()) as { rows?: unknown[] };
      const r = data.rows ?? [];
      setRows(r);
      setStatus(r.length > 0 ? 'ok' : 'empty');
    } catch {
      setStatus('error');
    }
  }, [datasource, values, sampleId, bindingParamName]);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    // A binding report needs a sample recipient before it can be previewed.
    if (bindingParamName && !sampleId) { setStatus('no-sample'); return; }
    if (!sharedComplete) { setStatus('incomplete'); return; }
    setStatus('testing');
    timer.current = setTimeout(() => { void runTest(); }, 500);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [sharedComplete, runTest, sampleId, bindingParamName]);

  useEffect(() => { onValidChange(status === 'ok'); }, [status, onValidChange]);

  return (
    <div className="space-y-4">
      {shared.length > 0 ? (
        <div className="space-y-3">
          {shared.map((p) => (
            <div key={p.name} className="flex flex-col gap-1">
              <label className="text-xs text-[var(--color-muted)]">
                {p.label ?? p.name}{p.required && <span className="text-[var(--color-danger)]"> *</span>}
              </label>
              <ParamControl param={p} value={values[p.name] ?? ''} onChange={(v) => onChange(p.name, v)} />
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-[var(--color-faint)]">{t('noSharedParams')}</p>
      )}

      {bindingParamName && <p className="text-xs text-[var(--color-faint)]">{t('perRecipientNote')}</p>}

      <div className="rounded-md border border-[var(--color-border)] p-3 text-sm">
        {status === 'no-sample' && <p className="text-[var(--color-faint)]">{t('previewNoSample')}</p>}
        {status === 'incomplete' && <p className="text-[var(--color-faint)]">{t('previewIncomplete')}</p>}
        {status === 'testing' && <p className="text-[var(--color-muted)]"><i className="pi pi-spin pi-spinner mr-2" />{t('previewRunning')}</p>}
        {status === 'ok' && (
          <div className="space-y-2">
            <p className="text-[var(--color-success)]"><i className="pi pi-check-circle mr-1" />{t('previewOk')}</p>
            <PreviewRows rows={rows} />
            <Button label={t('previewRetry')} text size="small" onClick={() => void runTest()} />
          </div>
        )}
        {status === 'empty' && <p className="text-[var(--color-warning)]">{t('previewEmpty')}</p>}
        {status === 'error' && <p className="text-[var(--color-danger)]">{t('previewError')}</p>}
      </div>
    </div>
  );
}
