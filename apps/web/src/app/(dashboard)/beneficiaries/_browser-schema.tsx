import type { BrowserColumn, BrowserFilter } from '@/components/DataBrowser/types';
import type { BeneficiaryRow } from '@/lib/api/beneficiary';
import { formatDate } from '@/lib/format/datetime';
import { TagChip } from '@/components/beneficiaries/TagChip';
import type { BeneficiaryCatalogs } from '@/components/beneficiaries/useBeneficiaryCatalogs';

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
 * Build the beneficiary list columns. Catalog-backed fields (gender, grade)
 * render the locale label via `cat.labelOf`, and the gender filter/edit use the
 * catalog options. Call from a client component that holds `useBeneficiaryCatalogs()`.
 */
export function buildBeneficiaryColumns(cat: BeneficiaryCatalogs): BrowserColumn<BeneficiaryRow>[] {
  return [
  {
    key: 'firstName',
    header: 'Name',
    sortable: true,
    render: (_v, row) => [row.firstName, row.lastName].filter(Boolean).join(' ') || '—',
  },
  {
    key: 'email',
    header: 'Email',
    sortable: true,
    editable: true,
    editType: 'text',
  },
  {
    key: 'username',
    header: 'Username',
    sortable: true,
  },
  {
    key: 'status',
    header: 'Status',
    sortable: true,
    filterable: true,
    filterType: 'select',
    filterOptions: [
      { label: 'Active', value: 'active' },
      { label: 'Inactive', value: 'inactive' },
    ],
    editable: true,
    editType: 'select',
    editOptions: [
      { label: 'Active', value: 'active' },
      { label: 'Inactive', value: 'inactive' },
    ],
    render: (_v, row) => <StatusBadge status={row.status} />,
  },
  {
    key: 'genderCt',
    header: 'Gender',
    filterable: true,
    filterType: 'select',
    filterOptions: cat.options.GENDER ?? [],
    editable: true,
    editType: 'select',
    editOptions: cat.options.GENDER ?? [],
    render: (_v, row) => cat.labelOf('GENDER', row.genderCt) || '—',
  },
  {
    key: 'gradeLevel',
    header: 'Grade',
    editable: true,
    editType: 'select',
    editOptions: cat.options.GRADE_LEVEL ?? [],
    render: (_v, row) => cat.labelOf('GRADE_LEVEL', row.gradeLevel) || '—',
  },
  {
    key: 'birthDate',
    header: 'Birth date',
    render: (_v, row) => formatDate(row.birthDate),
  },
  {
    key: 'office',
    header: 'Office',
    render: (_v, row) => row.office?.name ?? '—',
  },
  {
    // Display-only (T4 server-side array-containment filter is a follow-up).
    key: 'tags',
    header: 'Tags',
    render: (_v, row) =>
      row.tags.length > 0 ? (
        <span className="inline-flex flex-wrap gap-1">
          {row.tags.slice(0, 3).map((tag) => <TagChip key={tag} tag={tag} />)}
          {row.tags.length > 3 && <span className="text-xs text-[var(--color-muted)]">+{row.tags.length - 3}</span>}
        </span>
      ) : (
        '—'
      ),
  },
  {
    key: 'createdAt',
    header: 'Created',
    sortable: true,
    render: (_v, row) => formatDate(row.createdAt),
  },
  ];
}

export const BENEFICIARY_FILTERS: BrowserFilter[] = [
  {
    key: 'status',
    label: 'Status',
    type: 'select',
    options: [
      { label: 'Active', value: 'active' },
      { label: 'Inactive', value: 'inactive' },
    ],
  },
  { key: 'genderCt', label: 'Gender', type: 'text' },
  { key: 'officeId', label: 'Office ID', type: 'text' },
];
