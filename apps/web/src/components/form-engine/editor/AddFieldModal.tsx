'use client';

// Form Engine — Add-field modal picker.
//
// A centered modal (`AppDialog`) listing the leaf field types grouped into
// Basic / Choice / Media & layout / Advanced buckets, plus an "Add section
// break" entry, with a search box. Replaces the former floating popover so the
// add-field surface shares the same modal language as Preview / History /
// Profiles / Catalog picker. Picking a type calls `onPick` and closes; picking
// the section entry calls `onAddSection` and closes.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import { AppDialog } from '@/components/ui/AppDialog';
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

export interface AddFieldModalProps {
  visible: boolean;
  onHide: () => void;
  onPick: (type: FormEngineFieldType) => void;
  onAddSection: () => void;
}

export function AddFieldModal({
  visible,
  onHide,
  onPick,
  onAddSection,
}: AddFieldModalProps) {
  const t = useTranslations('formEngine.editor');
  const tType = useTranslations('formEngine.editor.fieldType');
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');

  // Reset + focus the search each time the modal opens.
  useEffect(() => {
    if (visible) {
      setQuery('');
      // Defer focus until after the dialog's open transition mounts the input.
      const id = window.setTimeout(() => searchRef.current?.focus(), 60);
      return () => window.clearTimeout(id);
    }
  }, [visible]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FIELD_TYPE_CATALOG;
    return FIELD_TYPE_CATALOG.filter(
      (e) =>
        tType(e.labelKey).toLowerCase().includes(q) ||
        e.type.toLowerCase().includes(q),
    );
  }, [query, tType]);

  const handlePick = (type: FormEngineFieldType) => {
    onPick(type);
    onHide();
  };

  return (
    <AppDialog
      visible={visible}
      onHide={onHide}
      header={t('addMenu.title')}
      modal
      dismissableMask
      className="fe-modal fe-ed-addfield-modal"
      contentClassName="fe-modal-content"
      style={{ width: 'min(720px, 95vw)' }}
      transitionOptions={{ disabled: true } as object}
    >
      <div className="fe-scope fe-ed-addfield">
        <div className="fe-ed-field fe-ed-addfield-search">
          <span className="p-input-icon-left" style={{ width: '100%' }}>
            <i className="pi pi-search" aria-hidden />
            <InputText
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('addMenu.searchPlaceholder')}
              className="w-full"
            />
          </span>
        </div>

        <div className="fe-ed-addfield-body">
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
                      key={entry.type}
                      className="fe-ed-addmenu-item"
                      onClick={() => handlePick(entry.type)}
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

          {filtered.length === 0 && (
            <div className="fe-ed-empty">
              <i className="pi pi-search" aria-hidden />
              <span className="fe-ed-empty-text">{t('noMatchingFields')}</span>
            </div>
          )}
        </div>

        <div className="fe-ed-addmenu-section">
          <Button
            type="button"
            text
            className="fe-ed-addmenu-item"
            onClick={() => {
              onAddSection();
              onHide();
            }}
          >
            <span className="fe-ed-addmenu-item-icon">
              <i className="pi pi-bars" aria-hidden />
            </span>
            {t('addMenu.sectionTitle')}
          </Button>
        </div>
      </div>
    </AppDialog>
  );
}
