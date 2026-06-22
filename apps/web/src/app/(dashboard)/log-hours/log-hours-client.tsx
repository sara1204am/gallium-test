'use client';

/**
 * LogHoursClient — global /log-hours list.
 *
 * Fetches the current user's activity events across all beneficiaries via
 * listMyActivityEvents(), renders them in a PrimeReact DataTable, and exposes
 * a "+ Log hours" button that opens the LogActivityDialog.
 */

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Button } from 'primereact/button';
import { listMyActivityEvents, type SpecialistEventRow } from '@/lib/api/docs-hours';
import { LogActivityDialog } from '@/components/beneficiaries/LogActivityDialog';

// ── Formatters ─────────────────────────────────────────────────────────────────

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
}

// ── Sub-renderers ──────────────────────────────────────────────────────────────

function KindPill({ kind }: { kind: string }) {
  const t = useTranslations('case.logActivityDialog');
  const direct = kind === 'direct';
  return (
    <span
      style={{
        display: 'inline-block',
        fontSize: 11,
        fontWeight: 600,
        padding: '2px 8px',
        borderRadius: 20,
        background: direct ? 'var(--color-primary-soft, #eff6ff)' : 'var(--color-warning-soft, #fffbeb)',
        color: direct ? 'var(--color-primary, #2563eb)' : 'var(--color-warning-fg, #92400e)',
        border: `1px solid ${direct ? 'var(--color-primary-border, #bfdbfe)' : 'var(--color-warning-border, #fcd34d)'}`,
      }}
    >
      {direct ? t('kindDirect') : t('kindIndirect')}
    </span>
  );
}

// ── Component ──────────────────────────────────────────────────────────────────

export function LogHoursClient() {
  const t = useTranslations('logHours');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [globalFilter, setGlobalFilter] = useState('');

  const { data, isLoading, isError, refetch } = useQuery<SpecialistEventRow[]>({
    queryKey: ['my-activity-events'],
    queryFn: () => listMyActivityEvents(),
    staleTime: 30_000,
  });

  const rows: SpecialistEventRow[] = data ?? [];

  // ── Column body templates ────────────────────────────────────────────────────

  const dateBody = (row: SpecialistEventRow) => formatDate(row.eventDate);

  const kindBody = (row: SpecialistEventRow) => <KindPill kind={row.hoursKind} />;

  const beneficiaryBody = (row: SpecialistEventRow) => (
    <Link
      href={`/beneficiaries/${row.beneficiaryId}`}
      style={{ color: 'var(--color-primary, #2563eb)', textDecoration: 'none', fontWeight: 500 }}
    >
      {row.beneficiary.caseCode ? `[${row.beneficiary.caseCode}] ` : ''}
      {[row.beneficiary.firstName, row.beneficiary.lastName].filter(Boolean).join(' ')}
    </Link>
  );

  const activityBody = (row: SpecialistEventRow) => row.activity.name;

  const centerBody = (row: SpecialistEventRow) => row.center?.name ?? '—';

  const hoursBody = (row: SpecialistEventRow) => Number(row.hours).toFixed(2);

  const specialistsBody = (row: SpecialistEventRow) =>
    row.specialists.length > 0
      ? row.specialists
          .map((s) => [s.user.firstName, s.user.lastName].filter(Boolean).join(' '))
          .join(', ')
      : '—';

  // ── Render ────────────────────────────────────────────────────────────────────

  if (isError) {
    return (
      <div style={{ padding: 24, color: 'var(--color-danger, #dc2626)', fontSize: 13 }}>
        {t('loadError')}
      </div>
    );
  }

  return (
    <>
      {/* Search + action bar */}
      <div style={S.toolbar}>
        <input
          type="search"
          placeholder={t('searchPlaceholder')}
          value={globalFilter}
          onChange={(e) => setGlobalFilter(e.target.value)}
          style={S.searchInput}
          aria-label={t('searchPlaceholder')}
        />
        <Button
          label={t('logBtn')}
          icon="pi pi-plus"
          size="small"
          onClick={() => setDialogOpen(true)}
          style={{ whiteSpace: 'nowrap' }}
        />
      </div>

      {/* Table */}
      <DataTable
        value={rows}
        loading={isLoading}
        globalFilter={globalFilter}
        globalFilterFields={[
          'hoursKind',
          'activity.name',
          'center.name',
          'beneficiary.firstName',
          'beneficiary.lastName',
          'beneficiary.caseCode',
        ]}
        sortField="eventDate"
        sortOrder={-1}
        paginator
        rows={25}
        rowsPerPageOptions={[10, 25, 50]}
        removableSort
        emptyMessage={
          <div style={S.empty}>
            <i className="pi pi-clock" style={{ fontSize: 32, color: 'var(--color-muted)', marginBottom: 8 }} />
            <p style={{ margin: 0, fontSize: 14, color: 'var(--color-muted)' }}>{t('empty')}</p>
          </div>
        }
        style={{ fontSize: 13 }}
        size="small"
        stripedRows
      >
        <Column
          field="eventDate"
          header={t('col.date')}
          body={dateBody}
          sortable
          style={{ minWidth: 150 }}
        />
        <Column
          field="hoursKind"
          header={t('col.kind')}
          body={kindBody}
          sortable
          style={{ minWidth: 100 }}
        />
        <Column
          field="beneficiary.lastName"
          header={t('col.beneficiary')}
          body={beneficiaryBody}
          sortable
          style={{ minWidth: 180 }}
        />
        <Column
          field="activity.name"
          header={t('col.activity')}
          body={activityBody}
          sortable
          style={{ minWidth: 160 }}
        />
        <Column
          field="center.name"
          header={t('col.center')}
          body={centerBody}
          sortable
          style={{ minWidth: 130 }}
        />
        <Column
          field="hours"
          header={t('col.hours')}
          body={hoursBody}
          sortable
          style={{ minWidth: 80, textAlign: 'right' }}
        />
        <Column
          header={t('col.specialists')}
          body={specialistsBody}
          style={{ minWidth: 180 }}
        />
      </DataTable>

      {/* Log-hours dialog — no beneficiary lock, full pickers */}
      <LogActivityDialog
        visible={dialogOpen}
        allowGroup
        onLogged={() => {
          setDialogOpen(false);
          void refetch();
        }}
        onCancel={() => setDialogOpen(false)}
      />
    </>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    flexShrink: 0,
  },
  searchInput: {
    flex: 1,
    padding: '7px 10px',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius, 6px)',
    fontSize: 13,
    outline: 'none',
    background: 'var(--color-surface)',
    color: 'var(--color-fg)',
    minWidth: 0,
  },
  empty: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '40px 0',
  },
};
