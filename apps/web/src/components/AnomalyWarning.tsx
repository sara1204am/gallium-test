'use client';

import type { AnomalyWarning as Warning } from '@/hooks/useAnomalyDetect';

interface AnomalyWarningProps {
  warnings: Warning[];
  detecting?: boolean;
}

const SEVERITY_STYLES: Record<Warning['severity'], string> = {
  high: 'bg-red-50 border-red-300 text-red-700',
  medium: 'bg-yellow-50 border-yellow-300 text-yellow-700',
  low: 'bg-blue-50 border-blue-300 text-blue-700',
};

const SEVERITY_ICON: Record<Warning['severity'], string> = {
  high: '⚠',
  medium: '⚠',
  low: 'ℹ',
};

export function AnomalyWarning({ warnings, detecting }: AnomalyWarningProps) {
  if (!detecting && warnings.length === 0) return null;

  if (detecting) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-gray-400 py-1">
        <span className="animate-pulse">●</span>
        <span>Checking for duplicates…</span>
      </div>
    );
  }

  return (
    <ul className="space-y-1.5 mt-1" role="alert" aria-live="polite">
      {warnings.map((w, i) => (
        <li
          key={`${w.field}-${i}`}
          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${SEVERITY_STYLES[w.severity]}`}
        >
          <span className="mt-px flex-shrink-0">{SEVERITY_ICON[w.severity]}</span>
          <span>
            <strong>{w.field}:</strong> {w.message}
          </span>
        </li>
      ))}
    </ul>
  );
}
