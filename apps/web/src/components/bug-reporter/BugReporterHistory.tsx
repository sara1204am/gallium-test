'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Message } from 'primereact/message';
import { Panel } from 'primereact/panel';

interface HistoryItem {
  id: string;
  title: string;
  description: string;
  severity: string;
  status: string;
  pageUrl: string | null;
  createdAt: string;
}

interface BugReporterHistoryProps {
  onBack: () => void;
}

function formatRelative(iso: string, lang: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const days = Math.floor(diffMs / 86400_000);
  const hours = Math.floor(diffMs / 3600_000);
  if (days >= 1) return new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(-days, 'day');
  if (hours >= 1) return new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(-hours, 'hour');
  return new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(-Math.floor(diffMs / 60_000), 'minute');
}

export function BugReporterHistory({ onBack }: BugReporterHistoryProps) {
  const t = useTranslations('bugReporter');
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/user/bug-reports?limit=5', { credentials: 'same-origin' })
      .then(async (r) => {
        if (!r.ok) throw new Error('http');
        const body = (await r.json()) as { items: Array<{ id: string; title: string; description: string; severity: string; status: string; pageUrl: string | null; createdAt: string }> };
        if (!cancelled) {
          setItems(body.items.map((it) => ({
            id: it.id,
            title: it.title,
            description: it.description,
            severity: it.severity,
            status: it.status,
            pageUrl: it.pageUrl,
            createdAt: it.createdAt,
          })));
        }
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="flex flex-col gap-3 min-w-0">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold">{t('history.title')}</h3>
        <Button label={t('history.back')} icon="pi pi-arrow-left" size="small" severity="secondary" text onClick={onBack} type="button" />
      </div>
      {items === null && !error && (
        <div className="flex justify-center py-6">
          <ProgressSpinner style={{ width: 32, height: 32 }} />
        </div>
      )}
      {error && <Message severity="error" text={t('history.errorLoad')} className="w-full" />}
      {items && items.length === 0 && <Message severity="info" text={t('history.empty')} className="w-full" />}
      {items && items.length > 0 && (
        <ul className="flex flex-col gap-2 min-w-0">
          {items.map((item) => (
            <li key={item.id} className="min-w-0">
              <Panel
                header={
                  <div className="flex items-center gap-2 w-full min-w-0">
                    <span className="text-sm font-medium truncate flex-1 min-w-0">{item.title}</span>
                    <Tag
                      value={item.status}
                      severity={item.status === 'resolved' ? 'success' : item.status === 'closed' ? 'secondary' : item.status === 'escalated' ? 'danger' : item.status === 'in_progress' ? 'warning' : 'info'}
                      className="shrink-0"
                    />
                  </div>
                }
                toggleable
                collapsed
              >
                <p className="text-xs text-color-secondary">{formatRelative(item.createdAt, 'es')}</p>
                <p className="text-sm whitespace-pre-wrap mt-1 break-words">{item.description}</p>
                <p className="text-xs text-color-secondary mt-1 break-all">
                  <Tag
                    value={item.severity}
                    severity={item.severity === 'high' ? 'danger' : item.severity === 'medium' ? 'warning' : 'success'}
                    className="mr-1"
                  />{' '}
                  {item.pageUrl ?? ''}
                </p>
              </Panel>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
