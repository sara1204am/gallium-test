'use client';
import { useEffect, useRef, useState } from 'react';
import { ProgressBar } from 'primereact/progressbar';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';

interface ProgressState {
  sentCount: number;
  failedCount: number;
  totalCount: number;
  done: boolean;
}

interface RecipientStatus {
  id: string;
  externalId: string;
  name: string;
  email?: string | null;
  status: string;
  processedAt?: string | null;
}

interface Props {
  broadcastId: string;
  totalCount: number;
  initialStatus?: string;
  recipients?: RecipientStatus[];
  onPause?: () => void;
  onCancel?: () => void;
}

export default function BroadcastProgress({
  broadcastId,
  totalCount,
  initialStatus = 'pending',
  recipients = [],
  onPause,
  onCancel,
}: Props) {
  const t = useTranslations('reports.broadcasting.progress');
  const [progress, setProgress] = useState<ProgressState>({
    sentCount: 0,
    failedCount: 0,
    totalCount,
    done: initialStatus === 'done' || initialStatus === 'failed' || initialStatus === 'cancelled',
  });

  const eventSourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (initialStatus === 'done' || initialStatus === 'cancelled' || initialStatus === 'failed') return;

    const es = new EventSource(`/api/reports/broadcasting/${broadcastId}/progress`);
    eventSourceRef.current = es;

    es.onmessage = (event: MessageEvent<string>) => {
      try {
        const data = JSON.parse(event.data) as ProgressState;
        setProgress(data);
        if (data.done) es.close();
      } catch {
        // ignore parse errors
      }
    };

    es.onerror = () => {
      es.close();
    };

    return () => {
      es.close();
    };
  }, [broadcastId, initialStatus]);

  const percent = progress.totalCount > 0
    ? Math.round(((progress.sentCount + progress.failedCount) / progress.totalCount) * 100)
    : 0;

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <div className="flex items-center justify-between text-sm">
          <span>{t('title')}</span>
          <span className="text-[var(--color-muted)]">
            {progress.sentCount + progress.failedCount} / {progress.totalCount}
          </span>
        </div>
        <ProgressBar value={percent} showValue={false} style={{ height: '8px' }} />
        <div className="flex gap-4 text-xs text-[var(--color-muted)]">
          <span className="text-[var(--color-success)]">{t('sent', { count: progress.sentCount })}</span>
          {progress.failedCount > 0 && (
            <span className="text-[var(--color-danger)]">{t('failed', { count: progress.failedCount })}</span>
          )}
        </div>
      </div>

      {!progress.done && (
        <div className="flex gap-2">
          {onPause && (
            <Button
              label={t('pause')}
              icon="pi pi-pause"
              severity="secondary"
              outlined
              size="small"
              onClick={onPause}
            />
          )}
          {onCancel && (
            <Button
              label={t('cancel')}
              icon="pi pi-times"
              severity="danger"
              text
              size="small"
              onClick={onCancel}
            />
          )}
        </div>
      )}

      {recipients.length > 0 && (
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-left text-[var(--color-muted)]">
              <th className="py-1 pr-3">{t('columns.name')}</th>
              <th className="py-1 pr-3">{t('columns.email')}</th>
              <th className="py-1 pr-3">{t('columns.status')}</th>
              <th className="py-1">{t('columns.processed')}</th>
            </tr>
          </thead>
          <tbody>
            {recipients.map((r) => (
              <tr key={r.id} className="border-b">
                <td className="py-1 pr-3">{r.name}</td>
                <td className="py-1 pr-3 text-[var(--color-muted)]">{r.email ?? '—'}</td>
                <td className="py-1 pr-3">
                  <span className={
                    r.status === 'sent' ? 'text-[var(--color-success)]' :
                    r.status === 'failed' ? 'text-[var(--color-danger)]' :
                    'text-[var(--color-faint)]'
                  }>
                    {r.status}
                  </span>
                </td>
                <td className="py-1 text-[var(--color-faint)]">
                  {r.processedAt ? new Date(r.processedAt).toLocaleTimeString() : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
