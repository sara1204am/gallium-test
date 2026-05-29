'use client';

// SortDropdown — PrimeReact Dropdown over SORT_OPTIONS + an asc/desc direction toggle.

import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { SORT_OPTIONS, type SortField } from '@/lib/library-constants';
import { Icon } from '@/components/library/ui/Icon';

export type SortDir = 'asc' | 'desc';

export interface SortDropdownProps {
  field: SortField;
  dir: SortDir;
  onChange: (field: SortField, dir: SortDir) => void;
}

export function SortDropdown({ field, dir, onChange }: SortDropdownProps) {
  const t = useTranslations('dashboardPages');

  const options = SORT_OPTIONS.map((o) => ({
    value: o.value,
    label: t(`library.sort.${o.value}`),
  }));

  function handleFieldChange(e: { value: SortField }) {
    onChange(e.value, dir);
  }

  function toggleDir() {
    onChange(field, dir === 'asc' ? 'desc' : 'asc');
  }

  const dirLabel = dir === 'asc' ? t('library.sort.dirAsc') : t('library.sort.dirDesc');

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <Dropdown
        value={field}
        options={options}
        optionLabel="label"
        optionValue="value"
        onChange={handleFieldChange}
        aria-label={t('library.sort.label')}
        style={{ minWidth: 160 }}
      />
      <button
        type="button"
        onClick={toggleDir}
        aria-label={dirLabel}
        title={dirLabel}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 34,
          height: 34,
          background: 'var(--lib-surface)',
          border: '1px solid var(--lib-border)',
          borderRadius: 'var(--lib-radius-md)',
          cursor: 'pointer',
          color: 'var(--lib-fg-muted)',
        }}
      >
        <Icon name={dir === 'asc' ? 'arrowUp' : 'arrowDown'} size={14} />
      </button>
    </div>
  );
}
