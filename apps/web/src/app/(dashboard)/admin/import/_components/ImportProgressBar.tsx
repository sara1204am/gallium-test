'use client';

import { useEffect, useState } from 'react';
import { ProgressBar } from 'primereact/progressbar';
import { useTranslations } from 'next-intl';

export interface ImportProgressBarProps {
  processed: number;
  total: number;
  rate?: number;
  etaSeconds?: number;
  startedAt?: number;
  label?: string;
}

function formatEta(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}m ${s}s`;
}

export function ImportProgressBar({ processed, total, rate, etaSeconds, startedAt, label }: ImportProgressBarProps) {
  const t = useTranslations('dashboardPages.adminImport');
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);

  const percent = total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0;
  const computedRate = rate ?? (startedAt && processed > 0 ? processed / Math.max(1, (now - startedAt) / 1000) : 0);
  const computedEta = etaSeconds ?? (computedRate > 0 ? Math.max(0, (total - processed) / computedRate) : undefined);

  return (
    <div className="flex flex-col gap-2">
      <ProgressBar value={percent} showValue color="var(--color-primary)" />
      <div className="flex flex-wrap items-center gap-4" style={{ fontSize: 13, color: 'var(--color-muted)' }}>
        <span>
          {label ?? t('progress.label')}: <strong>{processed.toLocaleString()}</strong> / {total.toLocaleString()} ({percent}%)
        </span>
        {computedRate > 0 && <span>{t('progress.rate', { value: computedRate.toFixed(1) })}</span>}
        {computedEta !== undefined && <span>{t('progress.eta', { value: formatEta(computedEta) })}</span>}
      </div>
    </div>
  );
}
