'use client';

// Form Engine — Add-field menu (spec §6.3 / §6.6).
//
// A searchable popover listing the 14 leaf field types grouped into Basic /
// Choice / Media & layout / Advanced buckets, plus an "Add section break" entry
// at the bottom. Picking a type calls `onPick`; picking the section entry calls
// `onAddSection`. Closes on outside click + Escape.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import type { FormEngineFieldType } from '@ga10/shared';
import {
  FIELD_TYPE_CATALOG,
  type FieldTypeCatalogEntry,
} from './field-element';

const GROUP_ORDER: FieldTypeCatalogEntry['group'][] = [
  'basic',
  'choice',
  'media',
  'advanced',
];

export interface AddFieldMenuProps {
  onPick: (type: FormEngineFieldType) => void;
  onAddSection: () => void;
  onClose: () => void;
}

export function AddFieldMenu({ onPick, onAddSection, onClose }: AddFieldMenuProps) {
  const t = useTranslations('formEngine.editor');
  const tType = useTranslations('formEngine.editor.fieldType');
  const ref = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FIELD_TYPE_CATALOG;
    return FIELD_TYPE_CATALOG.filter(
      (e) =>
        tType(e.labelKey).toLowerCase().includes(q) ||
        e.type.toLowerCase().includes(q),
    );
  }, [query, tType]);

  return (
    <div className="fe-ed-addmenu" ref={ref} role="menu">
      <div className="fe-ed-field" style={{ marginBottom: 12 }}>
        <span className="p-input-icon-left" style={{ width: '100%' }}>
          <InputText
            // biome-ignore lint/a11y/noAutofocus: a popover menu's search should focus on open
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('addMenu.searchPlaceholder')}
            className="w-full"
          />
        </span>
      </div>

      {GROUP_ORDER.map((group) => {
        const entries = filtered.filter((e) => e.group === group);
        if (entries.length === 0) return null;
        return (
          <div className="fe-ed-addmenu-group" key={group}>
            <div className="fe-ed-addmenu-group-label">
              {t(`addMenu.group.${group}`)}
            </div>
            <div className="fe-ed-addmenu-grid">
              {entries.map((entry) => (
                <Button
                  type="button"
                  text
                  role="menuitem"
                  key={entry.type}
                  className="fe-ed-addmenu-item"
                  onClick={() => {
                    onPick(entry.type);
                    onClose();
                  }}
                >
                  <span className="fe-ed-addmenu-item-icon">
                    <i className={entry.icon} aria-hidden />
                  </span>
                  {tType(entry.labelKey)}
                </Button>
              ))}
            </div>
          </div>
        );
      })}

      <div className="fe-ed-addmenu-section">
        <Button
          type="button"
          text
          role="menuitem"
          className="fe-ed-addmenu-item"
          onClick={() => {
            onAddSection();
            onClose();
          }}
        >
          <span className="fe-ed-addmenu-item-icon">
            <i className="pi pi-bars" aria-hidden />
          </span>
          {t('addMenu.sectionTitle')}
        </Button>
      </div>
    </div>
  );
}
