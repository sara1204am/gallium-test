'use client';

import { useState } from 'react';
import type { CSSProperties } from 'react';

/**
 * Phase 1 placeholder tab bar mirroring the visual treatment of the
 * prototype's `TabMenu` (tm-components.jsx lines 365–401). The "Translations"
 * item gets the small accent dot per the prototype.
 *
 * In Phase 2 each tab will be wired to its own route under
 * `/admin/translations/(languages|versions|history|shared)`. For now they
 * are local state — clicking only changes the visual selection.
 */
const TAB_ITEMS = [
  { id: 'translations', label: 'Translations' },
  { id: 'languages', label: 'Languages' },
  { id: 'versions', label: 'Versions' },
  { id: 'history', label: 'History' },
  { id: 'shared', label: 'Shared' },
] as const;

type TabId = (typeof TAB_ITEMS)[number]['id'];

export function TabsBar() {
  const [active, setActive] = useState<TabId>('translations');
  return (
    <div
      style={{
        background: '#fff',
        borderBottom: '1px solid var(--tm-border)',
        display: 'flex',
        gap: 0,
        padding: '0 20px',
        position: 'sticky',
        top: 0,
        zIndex: 30,
      }}
      role="tablist"
    >
      {TAB_ITEMS.map((t) => {
        const isActive = t.id === active;
        const buttonStyle: CSSProperties = {
          padding: '10px 14px',
          fontSize: 13,
          fontWeight: isActive ? 600 : 400,
          color: isActive ? 'var(--tm-accent)' : 'var(--tm-text-3)',
          border: 'none',
          background: 'none',
          cursor: 'pointer',
          borderBottom: isActive
            ? '2px solid var(--tm-accent)'
            : '2px solid transparent',
          fontFamily: 'var(--tm-font)',
          transition: 'all 0.15s',
          marginBottom: -1,
        };
        return (
          <button
            type="button"
            key={t.id}
            role="tab"
            aria-selected={isActive}
            onClick={() => setActive(t.id)}
            style={buttonStyle}
          >
            {t.label}
            {t.id === 'translations' && (
              <span
                style={{
                  marginLeft: 5,
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: isActive ? 'var(--tm-accent)' : '#d1d5db',
                  display: 'inline-block',
                  verticalAlign: 'middle',
                }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
