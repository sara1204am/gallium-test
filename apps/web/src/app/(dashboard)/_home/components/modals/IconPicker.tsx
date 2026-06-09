'use client';

// Dashboard Builder — inline searchable PrimeIcon picker (8-col grid).
// Faithful port of the prototype `IconPickerInline`.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';

/** The picker's icon registry — ported verbatim from the prototype `ICONS`. */
export const ICONS: readonly string[] = [
  'pi-home',
  'pi-chart-bar',
  'pi-chart-line',
  'pi-chart-pie',
  'pi-th-large',
  'pi-table',
  'pi-users',
  'pi-user',
  'pi-folder',
  'pi-folder-open',
  'pi-book',
  'pi-bell',
  'pi-check-circle',
  'pi-star',
  'pi-flag',
  'pi-bolt',
  'pi-briefcase',
  'pi-building',
  'pi-compass',
  'pi-globe',
  'pi-heart',
  'pi-inbox',
  'pi-key',
  'pi-map',
  'pi-send',
  'pi-paperclip',
  'pi-shield',
  'pi-sliders-h',
  'pi-tag',
  'pi-wallet',
  'pi-calendar',
  'pi-clock',
  'pi-cog',
  'pi-database',
  'pi-desktop',
  'pi-eye',
  'pi-list',
  'pi-server',
  'pi-sitemap',
  'pi-sun',
];

export interface IconPickerProps {
  /** Selected icon key, or `null` for "no icon". */
  value: string | null;
  onChange: (icon: string | null) => void;
}

const SEARCH_INPUT_STYLE = {
  border: 'none',
  outline: 'none',
  flex: 1,
  font: 'inherit',
  fontSize: 13,
  background: 'transparent',
  color: 'var(--g-text)',
  boxShadow: 'none',
  padding: 0,
} as const;

export function IconPicker({ value, onChange }: IconPickerProps) {
  const t = useTranslations('dashboardPages.builder');
  const [q, setQ] = useState('');
  const icons = ICONS.filter((i) => i.replace('pi-', '').includes(q.toLowerCase()));

  return (
    <div>
      <div className="search" style={{ width: '100%', marginBottom: 10 }}>
        <i className="pi pi-search" />
        <InputText
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('iconPicker.searchPlaceholder')}
          style={SEARCH_INPUT_STYLE}
        />
      </div>
      <div className="icon-grid">
        <button
          type="button"
          className={`icon-cell${!value ? ' active' : ''}`}
          onClick={() => onChange(null)}
          title={t('iconPicker.noIcon')}
        >
          <i className="pi pi-ban" style={{ opacity: 0.6 }} />
        </button>
        {icons.map((ic) => (
          <button
            key={ic}
            type="button"
            className={`icon-cell${value === ic ? ' active' : ''}`}
            onClick={() => onChange(ic)}
          >
            <i className={`pi ${ic}`} />
          </button>
        ))}
      </div>
    </div>
  );
}
