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
          <div key={i} className="animate-pulse flex items-center justify-between p-3 border border-gray-100 dark:border-gray-800 rounded-lg">
            <div className="space-y-2">
              <div className="h-3 bg-gray-200 dark:bg-gray-800 rounded w-24" />
              <div className="h-2 bg-gray-200 dark:bg-gray-800 rounded w-32" />
            </div>
            <div className="h-4 bg-gray-200 dark:bg-gray-800 rounded-full w-16" />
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
      <div className="flex flex-col items-center justify-center py-6 text-center text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-dashed border-gray-200 dark:border-gray-700">
        <i className="pi pi-list text-2xl mb-2 text-gray-400" />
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
      default: return <span className="bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300 px-2 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase">{action}</span>;
    }
  };

  return (
    <div className="space-y-3 max-h-96 overflow-y-auto pr-2 custom-scrollbar">
      {logs.map((log: any) => (
        <div key={log.id} className="flex items-center justify-between p-3 border border-gray-100 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700 bg-white dark:bg-gray-900 rounded-xl transition-colors">
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
                {log.userId || 'Anonymous'}
              </span>
              {getActionBadge(log.actionType)}
            </div>
            <div className="flex items-center gap-2 mt-1 text-xs text-gray-500 dark:text-gray-400">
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
          onClick={loadMore}
          disabled={loadingMore}
          className="w-full py-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 rounded-lg transition-colors disabled:opacity-50"
        >
          {loadingMore ? <i className="pi pi-spin pi-spinner" /> : 'Load More'}
        </button>
      )}
    </div>
  );
}
