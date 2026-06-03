'use client';

import { useTranslations } from 'next-intl';
import type { JobState } from '../hooks/useAnonymizerJob';

export function ProgressPanel({ job }: { job: JobState }): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');

  let label: string;
  let color: string;
  switch (job.status) {
    case 'PENDING':
      label = t('progress.pending');
      color = 'gray';
      break;
    case 'DETECTING':
      label = job.pct < 30 ? t('progress.detecting') : t('progress.analyzing');
      color = 'blue';
      break;
    case 'REDACTING':
      label = job.pct < 90 ? t('progress.redacting') : t('progress.completing');
      color = job.pct >= 90 ? 'green' : 'orange';
      break;
    case 'DONE':
      label = t('progress.done');
      color = 'green';
      break;
    default:
      label = t('progress.failed');
      color = 'gray';
  }

  return (
    <div className="card fade-in" style={{ padding: 18 }}>
      <div className="row row--between" style={{ marginBottom: 12 }}>
        <div className="row" style={{ gap: 10 }}>
          {job.status !== 'DONE' && job.status !== 'FAILED' && <span className="spinner spinner--dark" />}
          {job.status === 'DONE' && <i className="pi pi-check-circle" style={{ color: 'var(--success)', fontSize: 18 }} />}
          {job.status === 'FAILED' && <i className="pi pi-times-circle" style={{ color: 'var(--danger)', fontSize: 18 }} />}
          <span style={{ fontWeight: 600 }} data-testid="job-status-label">{label}</span>
        </div>
        {job.status !== 'FAILED' && <span className="mono muted">{Math.round(job.pct)}%</span>}
      </div>
      {job.status !== 'FAILED' && (
        <div className="progress-track">
          <div
            className={`progress-bar progress-bar--${color}`}
            data-testid="job-progress-bar"
            style={{ width: `${Math.max(0, Math.min(100, job.pct))}%` }}
          />
        </div>
      )}
    </div>
  );
}
