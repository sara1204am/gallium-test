'use client';
import { useState, useCallback, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { Dropdown } from 'primereact/dropdown';

interface GeneratedReportRow {
  id: string;
  templateId: string;
  status: string;
  output: string;
  engine: string;
  filePath?: string | null;
  fileSize?: number | null;
  hash?: string | null;
  signedAt?: string | null;
  isLocal: boolean;
  createdAt: string;
  errorMessage?: string | null;
  template: { name: string; slug: string };
}

const STATUS_SEVERITY: Record<string, 'success' | 'warning' | 'danger' | 'secondary'> = {
  done: 'success',
  processing: 'warning',
  pending: 'secondary',
  failed: 'danger',
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

interface GeneratedReportListProps {
  /** Prefill a new generation with this report's params (§16.1 duplicate). */
  onDuplicateParams?: (row: GeneratedReportRow) => void;
}

export function GeneratedReportList({ onDuplicateParams }: GeneratedReportListProps = {}) {
  const t = useTranslations('reports.generated');
  const [rows, setRows] = useState<GeneratedReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [cursor, setCursor] = useState<string | undefined>();
  const [hasMore, setHasMore] = useState(false);

  const fetchRows = useCallback(async (nextCursor?: string, replace = false) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: '25' });
      if (statusFilter) params.set('status', statusFilter);
      if (nextCursor) params.set('cursor', nextCursor);
      const res = await fetch(`/api/reports/generated?${params.toString()}`, { credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json() as { items: GeneratedReportRow[]; nextCursor?: string };
      setRows((prev) => replace ? data.items : [...prev, ...data.items]);
      setCursor(data.nextCursor);
      setHasMore(Boolean(data.nextCursor));
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => { void fetchRows(undefined, true); }, [fetchRows]);

  const handleDownload = (row: GeneratedReportRow) => {
    if (!row.filePath) return;
    window.open(`/api/reports/download/${row.id}`, '_blank');
  };

  const handleVerify = (row: GeneratedReportRow) => {
    if (!row.hash) return;
    window.open(`/verify/${row.hash}`, '_blank');
  };

  // Copy a stable verification link to the clipboard. Prefer the content hash;
  // fall back to the report id (used by local/unhashed reports). §16.1 share.
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const handleShare = async (row: GeneratedReportRow) => {
    const link = `${window.location.origin}/verify/${row.hash ?? row.id}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedId(row.id);
      setTimeout(() => setCopiedId((cur) => (cur === row.id ? null : cur)), 2000);
    } catch {
      /* clipboard unavailable — no-op */
    }
  };

  const statusOptions = [
    { label: t('allStatuses'), value: '' },
    { label: t('status.done'), value: 'done' },
    { label: t('status.pending'), value: 'pending' },
    { label: t('status.processing'), value: 'processing' },
    { label: t('status.failed'), value: 'failed' },
  ];

  return (
    <div className="flex flex-col gap-4">
      {/* Filters */}
      <div className="flex gap-3 items-center flex-wrap">
        <Dropdown
          value={statusFilter}
          options={statusOptions}
          onChange={(e) => setStatusFilter(e.value as string)}
          placeholder={t('allStatuses')}
          className="min-w-[160px]"
        />
        <span className="text-sm text-[var(--color-muted)]">{t('filterHint')}</span>
      </div>

      {/* Table */}
      <div className="border border-[var(--color-border)] rounded-[var(--radius)] overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="bg-[var(--color-surface)]">
              <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('columns.template')}</th>
              <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('columns.status')}</th>
              <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('columns.engine')}</th>
              <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('columns.hash')}</th>
              <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('columns.signature')}</th>
              <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('columns.size')}</th>
              <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('columns.date')}</th>
              <th className="px-4 py-3 border-b border-[var(--color-border)]" />
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="text-center py-12 text-[var(--color-muted)]">
                  <i className="pi pi-spin pi-spinner mr-2" />{t('loading')}
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="text-center py-12 text-[var(--color-muted)]">
                  <i className="pi pi-inbox text-3xl block mb-2" />
                  {t('empty')}
                </td>
              </tr>
            ) : rows.map((row) => (
              <tr key={row.id} className="border-b border-[var(--color-border)] hover:bg-[var(--color-surface)] transition-colors">
                <td className="px-4 py-3">
                  <span className="font-medium">{row.template.name}</span>
                  {row.isLocal && (
                    <Tag value={t('localBadge')} severity="secondary" className="ml-2 text-xs" />
                  )}
                </td>
                <td className="px-4 py-3">
                  <Tag value={t(`status.${row.status}`)} severity={STATUS_SEVERITY[row.status] ?? 'secondary'} />
                </td>
                <td className="px-4 py-3 text-[var(--color-muted)]">{row.engine}</td>
                <td className="px-4 py-3">
                  {row.hash ? (
                    <code className="font-mono text-xs" title={row.hash}>{row.hash.slice(0, 10)}…</code>
                  ) : (
                    <span className="text-[var(--color-muted)]">—</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <Tag
                    value={row.signedAt ? t('signature.signed') : t('signature.unsigned')}
                    severity={row.signedAt ? 'success' : 'secondary'}
                    icon={row.signedAt ? 'pi pi-verified' : undefined}
                  />
                </td>
                <td className="px-4 py-3 text-[var(--color-muted)]">
                  {row.fileSize ? formatBytes(row.fileSize) : '—'}
                </td>
                <td className="px-4 py-3 text-[var(--color-muted)]">
                  {new Date(row.createdAt).toLocaleDateString()}
                </td>
                <td className="px-4 py-3">
                  <div className="flex gap-1 justify-end">
                    {row.filePath && !row.isLocal && (
                      <Button
                        icon="pi pi-download"
                        size="small"
                        text
                        tooltip={t('actions.download')}
                        tooltipOptions={{ position: 'left' }}
                        onClick={() => handleDownload(row)}
                      />
                    )}
                    {row.hash && (
                      <Button
                        icon="pi pi-qrcode"
                        size="small"
                        text
                        tooltip={t('actions.verify')}
                        tooltipOptions={{ position: 'left' }}
                        onClick={() => handleVerify(row)}
                      />
                    )}
                    <Button
                      icon={copiedId === row.id ? 'pi pi-check' : 'pi pi-share-alt'}
                      size="small"
                      text
                      tooltip={copiedId === row.id ? t('linkCopied') : t('actions.share')}
                      tooltipOptions={{ position: 'left' }}
                      onClick={() => void handleShare(row)}
                    />
                    {onDuplicateParams && (
                      <Button
                        icon="pi pi-copy"
                        size="small"
                        text
                        tooltip={t('actions.duplicate')}
                        tooltipOptions={{ position: 'left' }}
                        onClick={() => onDuplicateParams(row)}
                      />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {hasMore && (
        <Button
          label={t('loadMore')}
          severity="secondary"
          outlined
          className="self-center"
          loading={loading}
          onClick={() => void fetchRows(cursor)}
        />
      )}
    </div>
  );
}
