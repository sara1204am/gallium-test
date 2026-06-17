import type { BrowserColumn } from '@/components/DataBrowser/types';
import { textCol, numberCol, dateCol, catalogCol } from '@/components/DataBrowser/columns';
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

/**
 * Build the DMS list columns. Every column declares sort + a typed filter via
 * the shared column helpers; sort/filter are resolved server-side (see the
 * repository's DMS_SORT_FIELDS / DMS_FILTER_FIELDS). Column keys match the
 * server field names (`categoryCt`, `fileSize`, `scanStatus`) so the
 * FilterBuilder conditions translate directly.
 */
export function buildDmsColumns(labels: DmsColumnLabels): BrowserColumn<DmsListItem>[] {
  const scanLabelOf = (v: unknown): string => {
    const key = (v as string | null) ?? 'PENDING';
    return key === 'CLEAN'
      ? labels.scanLabels.clean
      : key === 'INFECTED'
        ? labels.scanLabels.infected
        : labels.scanLabels.pending;
  };

  return [
    textCol<DmsListItem>('name', labels.name, {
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
      exportValue: (row) => row.name,
    }),
    // Category code is stored in `categoryCt` server-side but exposed as
    // `category` on the DTO; key matches the server field for filter/sort.
    textCol<DmsListItem>('categoryCt', labels.category, {
      render: (_v, row) => row.category ?? '—',
      exportValue: (row) => row.category ?? '',
    }),
    numberCol<DmsListItem>('fileSize', labels.size, {
      render: (_v, row) => formatBytes(row.fileSize),
      exportValue: (row) => (row.fileSize == null ? '' : row.fileSize),
    }),
    catalogCol<DmsListItem>(
      'scanStatus',
      labels.scan,
      {
        options: [
          { label: labels.scanLabels.clean, value: 'CLEAN' },
          { label: labels.scanLabels.infected, value: 'INFECTED' },
          { label: labels.scanLabels.pending, value: 'PENDING' },
        ],
        labelOf: scanLabelOf,
      },
      {
        render: (_v, row) => <ScanChip status={row.scanStatus} labels={labels.scanLabels} />,
        exportValue: (row) => scanLabelOf(row.scanStatus),
      },
    ),
    dateCol<DmsListItem>('createdAt', labels.created),
  ];
}
