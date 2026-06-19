import type { BrowserColumn, BrowserFilter } from '@/components/DataBrowser/types';
import { textCol, dateCol, catalogCol, tagsCol } from '@/components/DataBrowser/columns';
import type { BeneficiaryRow } from '@/lib/api/beneficiary';
import { TagChip } from '@/components/beneficiaries/TagChip';
import type { BeneficiaryCatalogs, BeneficiaryCatalogCode } from '@/components/beneficiaries/useBeneficiaryCatalogs';

const STATUS_OPTIONS = [
  { label: 'Active', value: 'active' },
  { label: 'Inactive', value: 'inactive' },
];

function StatusBadge({ status }: { status: string | null }) {
  const active = status === 'active';
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 8px',
        borderRadius: 12,
        fontSize: 12,
        fontWeight: 500,
        background: active ? '#dcfce7' : '#f3f4f6',
        color: active ? '#166534' : '#6b7280',
      }}
    >
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

/**
 * Build the beneficiary list columns. Every column declares sort + a typed
 * filter via the shared column helpers; catalog-backed fields render the locale
 * label via `cat.labelOf` and edit/filter against the catalog options. Filters
 * and sort are resolved server-side (see the repository's SORT/FILTER configs).
 * Call from a client component that holds `useBeneficiaryCatalogs()`.
 */
export function buildBeneficiaryColumns(cat: BeneficiaryCatalogs): BrowserColumn<BeneficiaryRow>[] {
  return [
    textCol<BeneficiaryRow>('firstName', 'Name', {
      render: (_v, row) => [row.firstName, row.lastName].filter(Boolean).join(' ') || '—',
      exportValue: (row) => [row.firstName, row.lastName].filter(Boolean).join(' '),
    }),
    textCol<BeneficiaryRow>('email', 'Email', { editable: true, editType: 'text' }),
    textCol<BeneficiaryRow>('username', 'Username'),
    textCol<BeneficiaryRow>('caseCode', 'Case code'),
    catalogCol<BeneficiaryRow>('caseType', 'Case type', {
      options: cat.options.CASE_TYPE ?? [],
      labelOf: (v) => cat.labelOf('CASE_TYPE', v as string | null),
    }),
    catalogCol<BeneficiaryRow>('riskLevelCt', 'Risk', {
      options: cat.options.RISK_LEVEL ?? [],
      labelOf: (v) => cat.labelOf('RISK_LEVEL' as BeneficiaryCatalogCode, v as string | null),
    }, {
      render: (_v, row) => {
        const level = row.riskLevelCt ?? null;
        if (!level) return '—';
        const colors: Record<string, { bg: string; color: string }> = {
          low: { bg: '#dcfce7', color: '#166534' },
          medium: { bg: '#fef3c7', color: '#92400e' },
          high: { bg: '#ffedd5', color: '#9a3412' },
          critical: { bg: '#fee2e2', color: '#991b1b' },
        };
        const s = colors[level] ?? { bg: '#f3f4f6', color: '#6b7280' };
        return (
          <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 12, fontSize: 12, fontWeight: 500, background: s.bg, color: s.color }}>
            {level}
          </span>
        );
      },
    }),
    catalogCol<BeneficiaryRow>(
      'status',
      'Status',
      {
        options: STATUS_OPTIONS,
        labelOf: (v) => (v === 'active' ? 'Active' : 'Inactive'),
        editable: true,
      },
      {
        render: (_v, row) => <StatusBadge status={row.status} />,
        exportValue: (row) => (row.status === 'active' ? 'Active' : 'Inactive'),
      },
    ),
    catalogCol<BeneficiaryRow>('genderCt', 'Gender', {
      options: cat.options.GENDER ?? [],
      labelOf: (v) => cat.labelOf('GENDER', v as string | null),
      editable: true,
    }),
    catalogCol<BeneficiaryRow>('gradeLevel', 'Grade', {
      options: cat.options.GRADE_LEVEL ?? [],
      labelOf: (v) => cat.labelOf('GRADE_LEVEL', v as string | null),
      editable: true,
    }),
    dateCol<BeneficiaryRow>('birthDate', 'Birth date'),
    textCol<BeneficiaryRow>('office', 'Office', {
      render: (_v, row) => row.office?.name ?? '—',
      exportValue: (row) => row.office?.name ?? '',
    }),
    tagsCol<BeneficiaryRow>('tags', 'Tags', {
      render: (row) =>
        row.tags.length > 0 ? (
          <span className="inline-flex flex-wrap gap-1">
            {row.tags.slice(0, 3).map((tag) => (
              <TagChip key={tag} tag={tag} />
            ))}
            {row.tags.length > 3 && (
              <span className="text-xs text-[var(--color-muted)]">+{row.tags.length - 3}</span>
            )}
          </span>
        ) : (
          '—'
        ),
    }),
    dateCol<BeneficiaryRow>('createdAt', 'Created'),
  ];
}

export const BENEFICIARY_FILTERS: BrowserFilter[] = [
  {
    key: 'status',
    label: 'Status',
    type: 'select',
    options: STATUS_OPTIONS,
  },
  { key: 'genderCt', label: 'Gender', type: 'text' },
  { key: 'officeId', label: 'Office ID', type: 'text' },
];
