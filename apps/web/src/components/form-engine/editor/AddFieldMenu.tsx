'use client';

// Form Engine editor — add-field menu.
//
// FE-5 (editor canvas). A PrimeReact OverlayPanel listing every leaf field
// type plus a "section break" entry. Behavioural spec:
// casper-zn45/form-engine-ui/lib/fe-form-editor.js (`addField` / addFieldMenu).

import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { OverlayPanel } from 'primereact/overlaypanel';
import type { FormEngineFieldType } from '@ga10/shared';
import { FIELD_TYPE_CATALOG } from './field-element';

interface AddFieldMenuProps {
  /** Add a leaf field of the chosen type. */
  onAddField: (type: FormEngineFieldType) => void;
  /** Add a section sentinel. */
  onAddSection: () => void;
  disabled?: boolean;
}

/** The "+ Add field" trigger and its type-picker overlay. */
export function AddFieldMenu({
  onAddField,
  onAddSection,
  disabled,
}: AddFieldMenuProps) {
  const t = useTranslations('formEngine.editor');
  const tType = useTranslations('formEngine.editor.fieldType');
  const overlay = useRef<OverlayPanel>(null);

  return (
    <>
      <Button
        type="button"
        icon="pi pi-plus"
        label={t('addField')}
        size="small"
        disabled={disabled}
        onClick={(e) => overlay.current?.toggle(e)}
        aria-haspopup
        aria-label={t('addField')}
      />
      <OverlayPanel ref={overlay} dismissable>
        <div style={styles.grid} role="menu" aria-label={t('addField')}>
          {FIELD_TYPE_CATALOG.map((entry) => (
            <button
              key={entry.type}
              type="button"
              role="menuitem"
              style={styles.item}
              onClick={() => {
                onAddField(entry.type);
                overlay.current?.hide();
              }}
            >
              <span
                className="material-symbols-outlined"
                style={styles.icon}
                aria-hidden
              >
                {entry.icon}
              </span>
              <span>{tType(entry.labelKey)}</span>
            </button>
          ))}
        </div>
        <div style={styles.divider} />
        <button
          type="button"
          role="menuitem"
          style={{ ...styles.item, ...styles.sectionItem }}
          onClick={() => {
            onAddSection();
            overlay.current?.hide();
          }}
        >
          <span
            className="material-symbols-outlined"
            style={styles.icon}
            aria-hidden
          >
            segment
          </span>
          <span>{t('addSection')}</span>
        </button>
      </OverlayPanel>
    </>
  );
}

const styles: Record<string, React.CSSProperties> = {
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(140px, 1fr))',
    gap: 4,
  },
  item: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 10px',
    background: 'transparent',
    border: '1px solid transparent',
    borderRadius: 'var(--radius)',
    cursor: 'pointer',
    fontSize: 13,
    textAlign: 'start',
    color: 'var(--color-fg)',
  },
  sectionItem: { width: '100%' },
  icon: { fontSize: 18, color: 'var(--color-muted)' },
  divider: {
    height: 1,
    background: 'var(--color-border)',
    margin: '6px 0',
  },
};
