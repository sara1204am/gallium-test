'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

interface Totals {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  byFeature: Array<{ feature: string; calls: number; inputTokens: number; outputTokens: number }>;
}

export function AiUsageClient() {
  const t = useTranslations('aiUsage');
  const [data, setData] = useState<Totals | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/admin/ai-usage', { credentials: 'include' })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  if (error) return <p style={{ color: '#b91c1c' }}>{error}</p>;
  if (!data) return <p style={{ color: 'var(--color-muted)' }}>Loading…</p>;

  const card: React.CSSProperties = { border: '1px solid var(--color-border)', borderRadius: 8, padding: 16, minWidth: 140 };
  return (
    <div>
      <div style={{ display: 'flex', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
        <div style={card}>
          <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{t('calls')}</div>
          <div style={{ fontSize: 24, fontWeight: 700 }}>{data.calls}</div>
        </div>
        <div style={card}>
          <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{t('inputTokens')}</div>
          <div style={{ fontSize: 24, fontWeight: 700 }}>{data.inputTokens.toLocaleString()}</div>
        </div>
        <div style={card}>
          <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{t('outputTokens')}</div>
          <div style={{ fontSize: 24, fontWeight: 700 }}>{data.outputTokens.toLocaleString()}</div>
        </div>
      </div>

      <h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 8px' }}>{t('byFeature')}</h2>
      {data.byFeature.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--color-muted)' }}>{t('empty')}</p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--color-muted)' }}>
              <th style={{ padding: '6px 8px' }}>{t('feature')}</th>
              <th style={{ padding: '6px 8px' }}>{t('calls')}</th>
              <th style={{ padding: '6px 8px' }}>{t('inputTokens')}</th>
              <th style={{ padding: '6px 8px' }}>{t('outputTokens')}</th>
            </tr>
          </thead>
          <tbody>
            {data.byFeature.map((f) => (
              <tr key={f.feature} style={{ borderTop: '1px solid var(--color-border)' }}>
                <td style={{ padding: '6px 8px' }}>{f.feature}</td>
                <td style={{ padding: '6px 8px' }}>{f.calls}</td>
                <td style={{ padding: '6px 8px' }}>{f.inputTokens.toLocaleString()}</td>
                <td style={{ padding: '6px 8px' }}>{f.outputTokens.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
