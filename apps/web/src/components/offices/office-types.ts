// `office-types.ts` — Shared office-type constants, colors, and path helper.
// Plain TypeScript: no JSX, no Prisma. Safe to import from server or client.

import type { OfficeType } from '@/lib/api/office';

// ─── Labels ───────────────────────────────────────────────────────────────────

export const OFFICE_TYPE_LABELS: Record<OfficeType, string> = {
  HQ: 'Headquarters',
  REGIONAL_OFFICE: 'Regional Office',
  HOSPITAL: 'Hospital',
  CLINIC: 'Clinic',
  PHARMACY: 'Pharmacy',
  LABORATORY: 'Laboratory',
  ADMINISTRATIVE: 'Administrative',
  WAREHOUSE: 'Warehouse',
  FIELD_OFFICE: 'Field Office',
  OTHER: 'Other',
};

// ─── Options (for dropdowns) ──────────────────────────────────────────────────

export const OFFICE_TYPE_OPTIONS: { label: string; value: OfficeType }[] = (
  Object.entries(OFFICE_TYPE_LABELS) as [OfficeType, string][]
).map(([value, label]) => ({ value, label }));

// ─── Colors (§4.2) ────────────────────────────────────────────────────────────

export const TYPE_COLORS: Record<OfficeType, { bg: string; text: string }> = {
  HQ:               { bg: '#ede9fe', text: '#6d28d9' },
  REGIONAL_OFFICE:  { bg: '#dbeafe', text: '#1d4ed8' },
  HOSPITAL:         { bg: '#fee2e2', text: '#dc2626' },
  CLINIC:           { bg: '#dcfce7', text: '#16a34a' },
  PHARMACY:         { bg: '#ccfbf1', text: '#0d9488' },
  LABORATORY:       { bg: '#f3e8ff', text: '#7c3aed' },
  ADMINISTRATIVE:   { bg: '#fef9c3', text: '#a16207' },
  WAREHOUSE:        { bg: '#ffedd5', text: '#c2410c' },
  FIELD_OFFICE:     { bg: '#cffafe', text: '#0e7490' },
  OTHER:            { bg: '#f3f4f6', text: '#374151' },
};

// ─── Path helper ──────────────────────────────────────────────────────────────

/** Minimal shape required by getOfficePath — avoids pulling in the full OfficeRow. */
export interface OfficeLike {
  id: string;
  name: string | null;
  code: string;
  officeDependencyId: string | null;
}

/**
 * Returns the ancestor path of an office joined by ' / '.
 * Example: 'Headquarters / East Coast Region / NYC General Hospital'
 */
export function getOfficePath(officeId: string, offices: OfficeLike[]): string {
  const path: string[] = [];
  let current: OfficeLike | undefined = offices.find(o => o.id === officeId);
  while (current) {
    path.unshift(current.name ?? current.code);
    current = current.officeDependencyId
      ? offices.find(o => o.id === current!.officeDependencyId)
      : undefined;
  }
  return path.join(' / ');
}
