'use client';

// IconPicker.tsx — Emoji icon picker for the office form.
// Ported from offices-components.jsx prototype.
// Spec §9.3 + §12.9: trigger div + 10×4 emoji grid popup + clear button + click-outside close.

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

/** 40 predefined office emojis — spec §9.3, 10 columns × 4 rows. */
const OFFICE_ICONS: string[] = [
  '🏢', '🏥', '🏨', '💊', '🔬', '📦', '🏕️', '🌎', '🌏', '🗂️',
  '🏛️', '🏪', '🏬', '🏭', '🧪', '🩺', '💉', '🧬', '📋', '🌐',
  '🚑', '🩻', '🏠', '🌿', '🔧', '📍', '💼', '🎯', '📊', '🌡️',
  '🧰', '⚕️', '🩹', '🔭', '🏆', '🏗️', '🚀', '🏄', '🌍', '🏔️',
];

export interface IconPickerProps {
  value: string | null;
  onChange: (v: string | null) => void;
}

/**
 * Trigger div showing the selected emoji (or "—") + helper text + chevron.
 * Clicking opens a 10-column × 4-row popup grid of 40 predefined emojis.
 * Active emoji is highlighted (bg #eff6ff, border #93c5fd).
 * A ✕ button clears the selection (sets null).
 * Click outside the component closes the popup.
 * Style per spec §12.9.
 */
export function IconPicker({ value, onChange }: IconPickerProps) {
  const t = useTranslations('dashboardPages.offices.iconPicker');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close popup when clicking outside the component.
  useEffect(() => {
    function handleMouseDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleMouseDown);
    return () => document.removeEventListener('mousedown', handleMouseDown);
  }, []);

  function handleSelect(icon: string) {
    onChange(icon);
    setOpen(false);
  }

  function handleClear(e: React.MouseEvent) {
    e.stopPropagation();
    onChange(null);
  }

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      {/* Trigger */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setOpen((prev) => !prev); }}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '7px 10px',
          cursor: 'pointer',
          userSelect: 'none',
          border: `1px solid ${open ? 'var(--primary-color, #3b82f6)' : '#ced4da'}`,
          borderRadius: 6,
          background: 'white',
          boxShadow: open ? '0 0 0 3px rgba(59,130,246,0.1)' : 'none',
          transition: 'border-color .13s, box-shadow .13s',
        }}
      >
        <span style={{ fontSize: 20, lineHeight: 1, minWidth: 22, textAlign: 'center' }}>
          {value ?? '—'}
        </span>
        <span style={{ fontSize: 12, color: '#94a3b8', flex: 1 }}>
          {value ? t('change') : t('pick')}
        </span>
        {value && (
          <button
            type="button"
            aria-label={t('clear')}
            onClick={handleClear}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 20,
              height: 20,
              color: '#94a3b8',
              borderRadius: '50%',
            }}
          >
            <i className="pi pi-times" style={{ fontSize: 11 }} />
          </button>
        )}
        <i
          className={`pi pi-chevron-${open ? 'up' : 'down'}`}
          style={{ fontSize: 11, color: '#94a3b8' }}
        />
      </div>

      {/* Emoji grid popup */}
      {open && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            zIndex: 3000,
            background: 'white',
            border: '1px solid #e5e7eb',
            borderRadius: 10,
            boxShadow: '0 8px 24px rgba(0,0,0,.13)',
            padding: 10,
            display: 'grid',
            // Fixed-width columns so the 10×4 grid sizes to its content and the
            // emoji buttons (whose intrinsic min-width is ~34px) can't force the
            // tracks to overflow the popup. width:max-content fits exactly.
            gridTemplateColumns: 'repeat(10, 30px)',
            gap: 4,
            width: 'max-content',
            maxWidth: '92vw',
            boxSizing: 'border-box',
          }}
        >
          {OFFICE_ICONS.map((icon) => {
            const isActive = value === icon;
            return (
              <button
                key={icon}
                type="button"
                onClick={() => handleSelect(icon)}
                style={{
                  background: isActive ? '#eff6ff' : 'transparent',
                  border: `1px solid ${isActive ? '#93c5fd' : 'transparent'}`,
                  borderRadius: 6,
                  cursor: 'pointer',
                  padding: 0,
                  width: 30,
                  height: 30,
                  fontSize: 17,
                  lineHeight: 1,
                  boxSizing: 'border-box',
                  transition: 'background .1s',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                onMouseEnter={(e) => {
                  if (!isActive) (e.currentTarget as HTMLButtonElement).style.background = '#f8fafc';
                }}
                onMouseLeave={(e) => {
                  if (!isActive) (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
                }}
              >
                {icon}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
