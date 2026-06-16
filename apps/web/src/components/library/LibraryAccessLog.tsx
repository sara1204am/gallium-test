'use client';

import { useState, useEffect } from 'react';
import { getLibraryAccessLog, type LibraryItem } from '@/lib/api/library';

export function LibraryAccessLog({ item }: { item: LibraryItem }) {
  const [logs, setLogs] = useState<any[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getLibraryAccessLog(item.id)
      .then((res) => {
        setLogs(res?.items ?? []);
        setNextCursor(res?.nextCursor ?? null);
      })
      .catch(() => setError('Failed to load access log'))
      .finally(() => setLoading(false));
  }, [item.id]);

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await getLibraryAccessLog(item.id, nextCursor);
      setLogs((prev) => [...prev, ...(res?.items ?? [])]);
      setNextCursor(res?.nextCursor ?? null);
    } catch {
      setError('Failed to load more entries');
    } finally {
      setLoadingMore(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map(i => (
          <div key={i} className="animate-pulse flex items-center justify-between p-3 border border-[var(--lib-border)] rounded-[var(--lib-radius-lg)]">
            <div className="space-y-2">
              <div className="h-3 bg-[var(--lib-surface-2)] rounded w-24" />
              <div className="h-2 bg-[var(--lib-surface-2)] rounded w-32" />
            </div>
            <div className="h-4 bg-[var(--lib-surface-2)] rounded-full w-16" />
          </div>
        ))}
      </div>
    );
  }

  if (error && logs.length === 0) {
    return <p className="text-sm text-red-500 py-4 text-center">{error}</p>;
  }

  if (logs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-6 text-center text-[var(--lib-fg-muted)] bg-[var(--lib-surface-2)] rounded-[var(--lib-radius-xl)] border border-dashed border-[var(--lib-border)]">
        <i className="pi pi-list text-2xl mb-2 text-[var(--lib-fg-subtle)]" />
        <p className="text-sm font-medium">No access logs found</p>
      </div>
    );
  }

  const maskIp = (ip: string | null) => {
    if (!ip) return 'Unknown IP';
    const parts = ip.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.${parts[2]}.*`;
    if (ip.includes(':')) {
      const v6 = ip.split(':');
      return `${v6[0]}:${v6[1]}:*`;
    }
    return ip;
  };

  const timeAgo = (dateStr: string) => {
    const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
    const ms = new Date(dateStr).getTime() - Date.now();
    const days = Math.round(ms / 86400000);
    if (Math.abs(days) > 0) return rtf.format(days, 'day');
    const hours = Math.round(ms / 3600000);
    if (Math.abs(hours) > 0) return rtf.format(hours, 'hour');
    return rtf.format(Math.round(ms / 60000), 'minute');
  };

  const getActionBadge = (action: string) => {
    switch (action.toLowerCase()) {
      case 'download': return <span className="bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400 px-2 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase">Download</span>;
      case 'view': return <span className="bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400 px-2 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase">View</span>;
      case 'preview': return <span className="bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400 px-2 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase">Preview</span>;
      default: return <span className="bg-[var(--lib-surface-2)] text-[var(--lib-fg-muted)] px-2 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase">{action}</span>;
    }
  };

  return (
    <div className="space-y-3 max-h-96 overflow-y-auto pr-2 custom-scrollbar">
      {logs.map((log: any) => (
        <div key={log.id} className="flex items-center justify-between p-3 border border-[var(--lib-border)] hover:border-[var(--lib-accent-border)] bg-[var(--lib-surface)] rounded-[var(--lib-radius-xl)] transition-colors">
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-[var(--lib-fg)]">
                {log.userId || 'Anonymous'}
              </span>
              {getActionBadge(log.actionType)}
            </div>
            <div className="flex items-center gap-2 mt-1 text-xs text-[var(--lib-fg-muted)]">
              <span className="flex items-center gap-1">
                <i className="pi pi-desktop text-[10px]" /> {maskIp(log.ipAddress)}
              </span>
              <span>•</span>
              <span title={new Date(log.createdAt).toLocaleString()}>
                {timeAgo(log.createdAt)}
              </span>
            </div>
          </div>
        </div>
      ))}
      {nextCursor && (
        <button
          type="button"
          onClick={loadMore}
          disabled={loadingMore}
          className="w-full py-2 text-xs font-medium text-[var(--lib-accent)] bg-[var(--lib-accent-surf)] hover:opacity-90 rounded-[var(--lib-radius-lg)] transition-colors disabled:opacity-50"
        >
          {loadingMore ? <i className="pi pi-spin pi-spinner" /> : 'Load More'}
        </button>
      )}
    </div>
  );
}
