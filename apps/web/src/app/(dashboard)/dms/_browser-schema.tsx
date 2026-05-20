import type { BrowserColumn } from '@/components/DataBrowser/types';
import type { DmsListItem } from '@/lib/api/dms';

const SCAN_STYLES: Record<string, { bg: string; color: string; icon: string }> = {
  CLEAN: { bg: '#d1fae5', color: '#065f46', icon: 'pi pi-check-circle' },
  INFECTED: { bg: '#fee2e2', color: '#991b1b', icon: 'pi pi-times-circle' },
  PENDING: { bg: '#fef3c7', color: '#92400e', icon: 'pi pi-clock' },
};

function formatBytes(n: number | null): string {
  if (n == null) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

interface ScanChipProps {
  status: string | null;
  labels: { clean: string; infected: string; pending: string };
}

function ScanChip({ status, labels }: ScanChipProps) {
  const key = status ?? 'PENDING';
  const style = SCAN_STYLES[key] ?? SCAN_STYLES.PENDING;
  const label =
    key === 'CLEAN' ? labels.clean : key === 'INFECTED' ? labels.infected : labels.pending;
  if (!style) return <span>{label}</span>;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: '2px 8px',
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 500,
        background: style.bg,
        color: style.color,
      }}
      role="status"
      aria-label={label}
    >
      <i className={style.icon} style={{ fontSize: 11 }} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export interface DmsColumnLabels {
  name: string;
  category: string;
  size: string;
  scan: string;
  created: string;
  scanLabels: { clean: string; infected: string; pending: string };
}

export function buildDmsColumns(labels: DmsColumnLabels): BrowserColumn<DmsListItem>[] {
  return [
    {
      key: 'name',
      header: labels.name,
      sortable: true,
      render: (_v, row) => (
        <div>
          <div style={{ fontWeight: 500 }}>{row.name}</div>
          {row.description && (
            <div style={{ color: 'var(--color-muted)', fontSize: 12, marginTop: 2 }}>
              {row.description}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'categoryCt',
      header: labels.category,
      sortable: true,
      render: (_v, row) => row.category ?? '—',
    },
    {
      key: 'fileSize',
      header: labels.size,
      sortable: true,
      render: (_v, row) => formatBytes(row.fileSize),
    },
    {
      key: 'scanStatus',
      header: labels.scan,
      sortable: true,
      render: (_v, row) => <ScanChip status={row.scanStatus} labels={labels.scanLabels} />,
    },
    {
      key: 'createdAt',
      header: labels.created,
      sortable: true,
      render: (_v, row) => new Date(row.createdAt).toLocaleString(),
    },
  ];
}
