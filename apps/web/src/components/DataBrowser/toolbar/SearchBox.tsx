'use client';

import { useTranslations } from 'next-intl';
import { cl } from '../styles';

// ─── Search input with leading icon ────────────────────────────────────────────

interface SearchBoxProps {
  value: string;
  onChange: (v: string) => void;
  /** Mobile layout: full-width input, icon-only (no clear ×). */
  mobile?: boolean;
}

export function SearchBox({ value, onChange, mobile = false }: SearchBoxProps) {
  const t = useTranslations('dataBrowser');

  if (mobile) {
    return (
      <span style={{ position: 'relative', flex: 1 }}>
        <span className="pi pi-search" style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-muted)', fontSize: 12, pointerEvents: 'none', zIndex: 1 }} />
        <input
          type="search"
          placeholder={t('searchPlaceholder')}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') onChange(''); }}
          className={cl.searchInput}
          aria-label={t('searchAriaLabel')}
          style={{ paddingLeft: 28, width: '100%' }}
        />
      </span>
    );
  }

  return (
    <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
      <span className="pi pi-search" style={{ position: 'absolute', left: 9, color: 'var(--color-muted)', fontSize: 13, zIndex: 1, pointerEvents: 'none' }} />
      <input
        type="search"
        placeholder={t('searchPlaceholder')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') onChange(''); }}
        className={cl.searchInput}
        aria-label={t('searchAriaLabel')}
      />
      {value && (
        <button type="button" onClick={() => onChange('')} style={{ position: 'absolute', right: 8, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-muted)', fontSize: 14, lineHeight: 1, padding: 0 }}>×</button>
      )}
    </span>
  );
}
