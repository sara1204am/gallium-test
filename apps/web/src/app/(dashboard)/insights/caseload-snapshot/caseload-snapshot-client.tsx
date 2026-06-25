'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import type { CaseloadSnapshotItem } from '@/lib/api/analytics';
import { fetchCaseloadSnapshot } from '@/lib/api/analytics';
import { InsightsScaffold } from '../_lib/insights-scaffold';

// ── KPI tile ──────────────────────────────────────────────────────────────────

function KpiTile({ label, value }: { label: string; value: string | number }) {
  return (
    <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '16px 20px', minWidth: 140 }}>
      <div style={{ fontSize: 11, color: 'var(--color-muted)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--color-fg)' }}>{value}</div>
    </div>
  );
}

// ── Status tag ─────────────────────────────────────────────────────────────────

type TagSeverity = 'success' | 'warning' | 'danger' | 'secondary' | 'info' | 'contrast' | undefined;

interface StatusInfo {
  severity: TagSeverity;
  label: string;
}

function getStatusInfo(
  idleDays: number | null,
  labels: { active: string; idle14: string; idle30: string; noActivity: string },
): StatusInfo {
  if (idleDays === null) return { severity: 'secondary', label: labels.noActivity };
  if (idleDays >= 30) return { severity: 'danger', label: labels.idle30 };
  if (idleDays >= 14) return { severity: 'warning', label: labels.idle14 };
  return { severity: 'success', label: labels.active };
}

// ── Main component ─────────────────────────────────────────────────────────────

export function CaseloadSnapshotClient() {
  const t = useTranslations('insights.caseloadSnapshot');

  const { data, isLoading, isError } = useQuery<{ rows: CaseloadSnapshotItem[] }>({
    queryKey: ['insights', 'caseload-snapshot'],
    queryFn: () => fetchCaseloadSnapshot(),
    staleTime: 60_000,
  });

  const rows = data?.rows ?? [];

  const kpis = useMemo(() => {
    const total = rows.length;
    const idle14 = rows.filter((r) => r.idleDays !== null && r.idleDays >= 14).length;
    const idle30 = rows.filter((r) => r.idleDays !== null && r.idleDays >= 30).length;
    return { total, idle14, idle30 };
  }, [rows]);

  const statusLabels = useMemo(
    () => ({
      active: t('status.active'),
      idle14: t('status.idle14'),
      idle30: t('status.idle30'),
      noActivity: t('status.noActivity'),
    }),
    [t],
  );

  if (isError) {
    return <div style={{ color: 'var(--color-danger)' }}>{t('loadError')}</div>;
  }

  return (
    <InsightsScaffold scroll={false}>
      {/* KPI row */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap', flexShrink: 0 }}>
        <KpiTile label={t('kpi.totalActive')} value={kpis.total} />
        <KpiTile label={t('kpi.idle14')} value={kpis.idle14} />
        <KpiTile label={t('kpi.idle30')} value={kpis.idle30} />
      </div>

      {/* Data table */}
      <div className="ins-table" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <DataTable
          value={rows}
          loading={isLoading}
          size="small"
          stripedRows
          paginator
          rows={25}
          scrollable
          scrollHeight="flex"
          emptyMessage={
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '32px 0' }}>
              <i className="pi pi-users" style={{ fontSize: 28, color: 'var(--color-muted)', marginBottom: 6 }} />
              <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>{t('empty')}</p>
            </div>
          }
          style={{ fontSize: 13 }}
        >
        <Column
          header={t('col.name')}
          body={(row: CaseloadSnapshotItem) => `${row.firstName} ${row.lastName}`}
          style={{ minWidth: 160 }}
        />
        <Column
          header={t('col.office')}
          body={(row: CaseloadSnapshotItem) => row.officeName ?? row.officeId ?? '—'}
          style={{ minWidth: 100 }}
        />
        <Column
          header={t('col.center')}
          body={(row: CaseloadSnapshotItem) => row.centerName ?? row.centerId ?? '—'}
          style={{ minWidth: 100 }}
        />
        <Column
          header={t('col.lastActivity')}
          body={(row: CaseloadSnapshotItem) =>
            row.lastActivityDate
              ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(row.lastActivityDate))
              : '—'
          }
          style={{ minWidth: 130 }}
        />
        <Column
          field="idleDays"
          header={t('col.idleDays')}
          body={(row: CaseloadSnapshotItem) => (row.idleDays !== null ? String(row.idleDays) : '—')}
          style={{ minWidth: 100 }}
        />
        <Column
          header={t('col.status')}
          body={(row: CaseloadSnapshotItem) => {
            const info = getStatusInfo(row.idleDays, statusLabels);
            return <Tag severity={info.severity} value={info.label} />;
          }}
          style={{ minWidth: 120 }}
        />
        </DataTable>
      </div>
    </InsightsScaffold>
  );
}

