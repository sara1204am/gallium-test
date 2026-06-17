'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Datasource, ParameterDef } from '@ga10/shared';

interface Props {
  datasource: Datasource;
  paramDefs: ParameterDef[];
}

export default function QueryPreview({ datasource, paramDefs }: Props) {
  const t = useTranslations('reports.dataBuilder');
  const [testParams, setTestParams] = useState<Record<string, string>>({});
  const [result, setResult] = useState<unknown[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function runPreview() {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch('/api/reports/datasource-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ datasource, params: testParams }),
      });
      if (!res.ok) {
        const body = (await res.json()) as { error?: { code?: string } };
        setError(body.error?.code ?? 'preview_failed');
        return;
      }
      const data = (await res.json()) as { rows: unknown[] };
      setResult(data.rows);
    } catch {
      setError('network_error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">{t('queryPreview')}</h3>

      {paramDefs.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {paramDefs.map((p) => (
            <div key={p.name}>
              <label className="mb-1 block text-xs font-medium text-[var(--color-muted)]">
                {p.label ?? p.name}
              </label>
              <input
                type="text"
                value={testParams[p.name] ?? ''}
                onChange={(e) =>
                  setTestParams((prev) => ({ ...prev, [p.name]: e.target.value }))
                }
                placeholder={t('testValue')}
                className="w-full rounded border border-[var(--color-border)] px-2 py-1 text-xs"
              />
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={runPreview}
        disabled={loading}
        className="rounded bg-gray-800 px-3 py-1.5 text-xs text-white hover:bg-gray-900 disabled:opacity-50"
      >
        {loading ? t('running') : t('runPreview')}
      </button>

      {error && <p className="text-xs text-[var(--color-danger)]">{t('errorPrefix', { error })}</p>}

      {result !== null && (
        <div className="overflow-auto rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] p-2">
          <p className="mb-1 text-xs text-[var(--color-muted)]">{t('rowCount', { count: result.length })}</p>
          <pre className="text-xs">{JSON.stringify(result.slice(0, 10), null, 2)}</pre>
          {result.length > 10 && (
            <p className="mt-1 text-xs text-[var(--color-faint)]">{t('moreRows', { count: result.length - 10 })}</p>
          )}
        </div>
      )}
    </div>
  );
}
