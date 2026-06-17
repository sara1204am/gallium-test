'use client';

// IconPicker.tsx — Emoji icon picker for the office form.
// Ported from offices-components.jsx prototype.
// Spec §9.3 + §12.9: trigger div + 10×4 emoji grid popup + clear button + click-outside close.
//
// The popup renders in a portal to <body> with position:fixed so it floats
// ABOVE modal dialogs (high z-index) and does not add to / get clipped by the
// modal's scroll container.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';

/** 40 predefined office emojis — spec §9.3, 10 columns × 4 rows. */
const OFFICE_ICONS: string[] = [
  '🏢', '🏥', '🏨', '💊', '🔬', '📦', '🏕️', '🌎', '🌏', '🗂️',
  '🏛️', '🏪', '🏬', '🏭', '🧪', '🩺', '💉', '🧬', '📋', '🌐',
  '🚑', '🩻', '🏠', '🌿', '🔧', '📍', '💼', '🎯', '📊', '🌡️',
  '🧰', '⚕️', '🩹', '🔭', '🏆', '🏗️', '🚀', '🏄', '🌍', '🏔️',
];

// Approximate popup size for flip/clamp positioning (10×30 cols + gaps + padding).
const POPUP_W = 356;
const POPUP_H = 176;

export interface IconPickerProps {
  value: string | null;
  onChange: (v: string | null) => void;
}

interface Pos {
  top: number;
  left: number;
}

/**
 * Trigger div showing the selected emoji (or "—") + helper text + chevron.
 * Clicking opens a 10-column × 4-row popup grid of 40 predefined emojis,
 * portaled to <body> (position:fixed) so it overlays modals cleanly.
 */
export function IconPicker({ value, onChange }: IconPickerProps) {
  const t = useTranslations('dashboardPages.offices.iconPicker');
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<Pos>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  // Position the popup just below the trigger, flipping above / clamping to the
  // viewport when there isn't room.
  const reposition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = r.bottom + 4;
    const flipUp = below + POPUP_H > window.innerHeight && r.top - POPUP_H - 4 > 0;
    const top = flipUp ? r.top - POPUP_H - 4 : below;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - POPUP_W - 8));
    setPos({ top, left });
  }, []);

  // Compute position synchronously before paint when opening.
  useLayoutEffect(() => {
    if (open) reposition();
  }, [open, reposition]);

  // Close on outside click; reposition on scroll/resize while open.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (popupRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onScrollResize() {
      reposition();
    }
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('scroll', onScrollResize, true); // capture: catch scroll in any container
    window.addEventListener('resize', onScrollResize);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('scroll', onScrollResize, true);
      window.removeEventListener('resize', onScrollResize);
    };
  }, [open, reposition]);

  function handleSelect(icon: string) {
    onChange(icon);
    setOpen(false);
  }

  function handleClear(e: React.MouseEvent) {
    e.stopPropagation();
    onChange(null);
  }

  return (
    <div ref={triggerRef} style={{ position: 'relative' }}>
      {/* Trigger */}
      {/* biome-ignore lint/a11y/useSemanticElements: this combobox trigger contains a nested clear <button>, so it cannot itself be a <button> (invalid nesting); button semantics via role + key handlers is the accessible alternative */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') setOpen((prev) => !prev);
          if (e.key === 'Escape') setOpen(false);
        }}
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
        <i className={`pi pi-chevron-${open ? 'up' : 'down'}`} style={{ fontSize: 11, color: '#94a3b8' }} />
      </div>

      {/* Emoji grid popup — portaled to <body>, fixed, above modals. */}
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popupRef}
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              zIndex: 11000, // above PrimeReact Dialog (~1100) and Toast
              background: 'white',
              border: '1px solid #e5e7eb',
              borderRadius: 10,
              boxShadow: '0 8px 24px rgba(0,0,0,.13)',
              padding: 10,
              display: 'grid',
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
          </div>,
          document.body,
        )}
    </div>
  );
}
