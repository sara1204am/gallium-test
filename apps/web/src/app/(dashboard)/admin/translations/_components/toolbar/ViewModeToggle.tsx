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
    // Restyled to the prototype `SegmentedToggle` (ui.jsx): a surface-2 track
    // with 3px inset padding holding two pill segments; the selected segment
    // gets a white fill + sh-sm. The chrome is driven through PrimeReact's
    // `pt` passthrough so no global CSS override is needed and behaviour
    // (persistence + onChange) is untouched.
    <SelectButton
      value={value}
      options={OPTIONS}
      optionLabel="label"
      optionValue="value"
      onChange={(e) => {
        if (e.value === 'table' || e.value === 'tree') onChange(e.value);
      }}
      pt={{
        root: {
          style: {
            display: 'inline-flex',
            padding: 3,
            gap: 2,
            background: 'var(--tm-surface-2)',
            border: '1px solid var(--tm-border)',
            borderRadius: 9,
          },
        },
        button: ({ context }: { context: { selected: boolean } }) => ({
          style: {
            border: 'none',
            background: context.selected ? 'var(--tm-surface)' : 'transparent',
            color: context.selected ? 'var(--tm-text)' : 'var(--tm-text-2)',
            boxShadow: context.selected ? 'var(--tm-sh-sm)' : 'none',
            borderRadius: 6,
            padding: 0,
            transition: 'all 0.12s',
          },
        }),
      }}
      itemTemplate={(opt: (typeof OPTIONS)[number]) => (
        // Match the prototype `SegmentedToggle` segment: 6px icon-label gap,
        // 13px / weight-600 label, sm padding.
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 11px',
            fontSize: 13,
            fontWeight: 600,
            fontFamily: 'var(--tm-font)',
          }}
        >
          <Icon name={opt.icon} size={15} color="currentColor" />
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
