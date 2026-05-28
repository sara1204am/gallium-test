'use client';

/**
 * View-mode toggle (FR-UX-09). Two-option `SelectButton`: Table | Tree.
 * Persists across reloads via `localStorage.ga10_tm_view_mode` and notifies
 * the parent through `onChange`. Designed to slot into the existing toolbar
 * without growing the row count.
 */
import { useEffect } from 'react';
import { SelectButton } from 'primereact/selectbutton';
import { Icon } from '../ui';

export type ViewMode = 'table' | 'tree';

const STORAGE_KEY = 'ga10_tm_view_mode';

const OPTIONS = [
  { label: 'Table', value: 'table' as const, icon: 'menu' as const },
  { label: 'Tree', value: 'tree' as const, icon: 'layers' as const },
];

export interface ViewModeToggleProps {
  value: ViewMode;
  onChange: (mode: ViewMode) => void;
}

export function ViewModeToggle({ value, onChange }: ViewModeToggleProps) {
  // Persist whenever the value changes.
  useEffect(() => {
    if (typeof window !== 'undefined') window.localStorage.setItem(STORAGE_KEY, value);
  }, [value]);

  return (
    <SelectButton
      value={value}
      options={OPTIONS}
      optionLabel="label"
      optionValue="value"
      onChange={(e) => {
        if (e.value === 'table' || e.value === 'tree') onChange(e.value);
      }}
      itemTemplate={(opt: (typeof OPTIONS)[number]) => (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '2px 4px',
            fontSize: 12,
            fontFamily: 'var(--tm-font)',
          }}
        >
          <Icon name={opt.icon} size={12} color="currentColor" />
          {opt.label}
        </span>
      )}
    />
  );
}

export function readPersistedViewMode(): ViewMode {
  if (typeof window === 'undefined') return 'table';
  const v = window.localStorage.getItem(STORAGE_KEY);
  return v === 'tree' ? 'tree' : 'table';
}
