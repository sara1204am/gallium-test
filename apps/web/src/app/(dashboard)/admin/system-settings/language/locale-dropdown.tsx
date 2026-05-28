'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

interface LocaleOption {
  code: string;
  flag: string;
  native: string;
}

const LOCALES: LocaleOption[] = [
  { code: 'en', flag: '🇬🇧', native: 'English' },
  { code: 'es', flag: '🇪🇸', native: 'Español' },
  { code: 'fr', flag: '🇫🇷', native: 'Français' },
  { code: 'pt', flag: '🇵🇹', native: 'Português' },
  { code: 'de', flag: '🇩🇪', native: 'Deutsch' },
  { code: 'it', flag: '🇮🇹', native: 'Italiano' },
  { code: 'ar', flag: '🇸🇦', native: 'العربية' },
];

export function LocaleDropdown({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations('adminPages.systemSettings.language.names');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current: LocaleOption = LOCALES.find((l) => l.code === value) ?? { code: 'es', flag: '🇪🇸', native: 'Español' };

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="listbox"
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 12,
          padding: '10px 14px',
          border: `1px solid ${open ? 'var(--color-primary)' : 'var(--color-border)'}`,
          borderRadius: 'var(--radius, 6px)', background: 'var(--color-bg)',
          boxShadow: open ? '0 0 0 3px rgba(37,99,235,0.2)' : 'none',
          cursor: 'pointer', fontSize: 14, textAlign: 'left',
        }}
      >
        <span style={{ fontSize: 22 }}>{current.flag}</span>
        <span style={{ flex: 1 }}>
          <span style={{ fontWeight: 600 }}>{current.native}</span>{' '}
          <span style={{ fontSize: 13, color: 'var(--color-muted)' }}>· {t(current.code)}</span>
        </span>
        <i className={`pi pi-chevron-${open ? 'up' : 'down'}`} style={{ fontSize: 12 }} />
      </button>
      {open && (
        <div
          role="listbox"
          style={{
            position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0,
            background: 'var(--color-bg)', border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius, 6px)', boxShadow: '0 8px 28px rgba(0,0,0,0.12)',
            margin: 0, padding: 4, zIndex: 10, maxHeight: 320, overflowY: 'auto',
          }}
        >
          {LOCALES.map((l) => {
            const active = l.code === value;
            return (
              <div
                key={l.code}
                role="option"
                aria-selected={active}
                tabIndex={0}
                onClick={() => { onChange(l.code); setOpen(false); }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { onChange(l.code); setOpen(false); } }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px',
                  cursor: 'pointer', borderRadius: 4,
                  background: active ? 'var(--color-surface, #f8fafc)' : 'transparent',
                  borderLeft: active ? '3px solid var(--color-primary)' : '3px solid transparent',
                }}
              >
                <span style={{ fontSize: 22 }}>{l.flag}</span>
                <span style={{ flex: 1 }}>
                  <span style={{ fontWeight: 600 }}>{l.native}</span>{' '}
                  <span style={{ fontSize: 13, color: 'var(--color-muted)' }}>· {t(l.code)}</span>
                </span>
                {active && <i className="pi pi-check" style={{ color: 'var(--color-primary)' }} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
