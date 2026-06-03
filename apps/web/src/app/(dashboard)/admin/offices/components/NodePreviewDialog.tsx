'use client';

/**
 * NodePreviewDialog — Read-only popup preview for a tree node.
 * Opens when a tree row is clicked. Ported from prototype
 * tmp/offices/office/offices-tree.jsx lines 29–97, spec §7.6.
 *
 * Layout (480 px PrimeReact Dialog):
 *  - Header: emoji icon + name + ancestor path
 *  - Body:   badges row; 2-col field grid (Parent full-width, then City/Country/Phone/GPS);
 *            HoursDisplay when hours present; Divider
 *  - Footer: Edit (primary) | Full details (secondary) | Close (text, margin-left auto)
 *
 * Stats chips are deferred to Phase 4 — not included here.
 */

import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { Chip } from 'primereact/chip';
import { Divider } from 'primereact/divider';
import { getOfficeStats, type OfficeRow } from '@/lib/api/office';
import { getOfficePath } from '@/components/offices/office-types';
import { StatusBadge, TypeBadge, CodeBadge } from '@/components/offices/badges';
import { HoursDisplay } from '@/components/offices/HoursDisplay';

// ─── Props ────────────────────────────────────────────────────────────────────

export interface NodePreviewDialogProps {
  office: OfficeRow | null;
  offices: OfficeRow[];
  visible: boolean;
  onHide: () => void;
  onEdit: (id: string) => void;
  onViewDetail: (id: string) => void;
}

// ─── Sub-component: muted uppercase field label ───────────────────────────────

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontSize: 10,
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '.5px',
        color: '#94a3b8',
        marginBottom: 2,
      }}
    >
      {children}
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export function NodePreviewDialog({
  office,
  offices,
  visible,
  onHide,
  onEdit,
  onViewDetail,
}: NodePreviewDialogProps) {
  const t = useTranslations('dashboardPages.offices');

  // Beneficiary / document / AI-spend counts for the chips (spec §7.6).
  const { data: stats } = useQuery({
    queryKey: ['office-stats', office?.id ?? 'none'],
    queryFn: () => getOfficeStats(office!.id),
    enabled: visible && !!office,
  });

  if (!office) return null;

  const parent = office.officeDependencyId
    ? offices.find((o) => o.id === office.officeDependencyId) ?? null
    : null;

  const officePath = getOfficePath(office.id, offices);

  // Non-empty scalar fields to show in the 2-col grid (after Parent)
  const scalarFields: { labelKey: string; value: string; mono?: boolean }[] = [
    { labelKey: 'detail.fieldCity',    value: office.cityCt      ?? '' },
    { labelKey: 'detail.fieldCountry', value: office.countryCt   ?? '' },
    { labelKey: 'detail.fieldPhone',   value: office.phone       ?? '' },
    { labelKey: 'detail.fieldGps',     value: office.gpsCoordinates ?? '', mono: true },
  ].filter((f) => f.value !== '');

  const hasHours = Array.isArray(office.hours) && office.hours.length > 0;

  // ── Footer ───────────────────────────────────────────────────────────────
  const footer = (
    <div style={{ display: 'flex', gap: 8, padding: '4px 0 0' }}>
      <Button
        label={t('actions.edit')}
        icon="pi pi-pencil"
        onClick={() => {
          onEdit(office.id);
          onHide();
        }}
      />
      <Button
        label={t('preview.fullDetails')}
        icon="pi pi-external-link"
        severity="secondary"
        onClick={() => {
          onViewDetail(office.id);
          onHide();
        }}
      />
      <Button
        label={t('preview.close')}
        icon="pi pi-times"
        text
        onClick={onHide}
        style={{ marginLeft: 'auto' }}
      />
    </div>
  );

  // ── Header ───────────────────────────────────────────────────────────────
  const header = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      {office.icon && (
        <span style={{ fontSize: 24, lineHeight: 1 }}>{office.icon}</span>
      )}
      <div>
        <div style={{ fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
          {office.name ?? office.code}
        </div>
        <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 1 }}>
          {officePath}
        </div>
      </div>
    </div>
  );

  return (
    <Dialog
      visible={visible}
      onHide={onHide}
      style={{ width: 480 }}
      draggable={false}
      resizable={false}
      modal
      header={header}
      footer={footer}
    >
      {/* ── Badges row ──────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
        <StatusBadge status={office.status} />
        {office.typeId && <TypeBadge typeId={office.typeId} />}
        <CodeBadge code={office.code} />
      </div>

      {/* ── Field grid ──────────────────────────────────────────────────── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '10px 20px',
          marginBottom: 16,
        }}
      >
        {/* Parent — full-width */}
        {parent && (
          <div style={{ gridColumn: '1 / -1' }}>
            <FieldLabel>{t('preview.parent')}</FieldLabel>
            <div style={{ fontSize: 13, color: '#3b82f6', fontWeight: 500 }}>
              {parent.icon && (
                <span style={{ marginRight: 4 }}>{parent.icon}</span>
              )}
              {parent.name ?? parent.code}
            </div>
          </div>
        )}

        {/* City / Country / Phone / GPS */}
        {scalarFields.map(({ labelKey, value, mono }) => (
          <div key={labelKey}>
            <FieldLabel>{t(labelKey as Parameters<typeof t>[0])}</FieldLabel>
            <div
              style={{
                fontSize: 13,
                color: '#1e293b',
                fontFamily: mono ? 'monospace' : 'inherit',
              }}
            >
              {value}
            </div>
          </div>
        ))}
      </div>

      {/* ── Hours ───────────────────────────────────────────────────────── */}
      {hasHours && (
        <div style={{ marginBottom: 14 }}>
          <FieldLabel>{t('detail.fieldHours')}</FieldLabel>
          <HoursDisplay hours={office.hours} />
        </div>
      )}

      {/* ── Divider + stats chips (beneficiaries / documents / AI) ──────── */}
      <Divider style={{ margin: '12px 0' }} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Chip
          label={`${stats ? stats.beneficiaryCount : '…'} ${t('stats.beneficiaries')}`}
          icon="pi pi-users"
          style={{ fontSize: 12 }}
        />
        <Chip
          label={`${stats ? stats.documentCount : '…'} ${t('stats.documents')}`}
          icon="pi pi-file"
          style={{ fontSize: 12 }}
        />
        {stats && stats.aiUsageCurrentMonthUsd > 0 && (
          <Chip
            label={`$${stats.aiUsageCurrentMonthUsd.toFixed(1)} ${t('stats.aiBudget')}`}
            icon="pi pi-sparkles"
            style={{ fontSize: 12 }}
          />
        )}
      </div>
    </Dialog>
  );
}
