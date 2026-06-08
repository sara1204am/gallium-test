'use client';

// `HoursDisplay` — Read-only operating hours table.
// Ported from offices-components.jsx prototype.
// Spec §12.3.

import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import type { OperatingHours } from '@/lib/api/office';

// ─── Component ────────────────────────────────────────────────────────────────

export interface HoursDisplayProps {
  hours: OperatingHours[] | null;
}

/**
 * Read-only DataTable with Days / Open / Close columns.
 * Renders an em dash when hours is empty or null.
 */
export function HoursDisplay({ hours }: HoursDisplayProps) {
  if (!hours || hours.length === 0) {
    return <span style={{ color: '#94a3b8' }}>{'—'}</span>;
  }
  return (
    <DataTable
      value={hours}
      size="small"
      showGridlines
      style={{ fontSize: 12 }}
    >
      <Column field="days" header="Days" />
      <Column field="openTime" header="Open" style={{ fontFamily: 'monospace', width: 80 }} />
      <Column field="closeTime" header="Close" style={{ fontFamily: 'monospace', width: 80 }} />
    </DataTable>
  );
}
