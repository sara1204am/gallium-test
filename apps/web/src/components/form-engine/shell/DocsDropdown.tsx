'use client';

// Form Engine — DocsDropdown (header action).
//
// Faithful port of the prototype's `DocsDropdown` (tmp/form_engine/src/ai.jsx):
// a "Docs" ghost button that opens a 320px menu of documentation shortcuts plus
// a "Contact support" footer link. Used in the SectionHeader actions slot.
//
// The menu items are presentational shortcuts (no live doc routes yet); they
// render with PrimeIcons and translated labels. Closes on outside click / Escape.

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';

interface DocItem {
  icon: string;
  labelKey: string;
  subKey: string;
}

const DOC_ITEMS: DocItem[] = [
  { icon: 'pi pi-book', labelKey: 'gettingStarted', subKey: 'gettingStartedSub' },
  {
    icon: 'pi pi-th-large',
    labelKey: 'fieldTypes',
    subKey: 'fieldTypesSub',
  },
  { icon: 'pi pi-code', labelKey: 'expressions', subKey: 'expressionsSub' },
  { icon: 'pi pi-tags', labelKey: 'catalogs', subKey: 'catalogsSub' },
  { icon: 'pi pi-sparkles', labelKey: 'aiTools', subKey: 'aiToolsSub' },
  {
    icon: 'pi pi-cloud-upload',
    labelKey: 'publishing',
    subKey: 'publishingSub',
  },
];

export function DocsDropdown() {
  const t = useTranslations('formEngine.docs');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="fe-docs-trigger" ref={ref}>
      <Button
        text
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <i className="pi pi-book" style={{ marginInlineEnd: 6 }} aria-hidden />
        {t('label')}
        <i
          className="pi pi-chevron-down"
          style={{ marginInlineStart: 6, fontSize: 12 }}
          aria-hidden
        />
      </Button>
      {open && (
        <div
          className="fe-docs-menu scale-in"
          role="menu"
          style={{
            position: 'absolute',
            insetInlineEnd: 0,
            top: 'calc(100% + 6px)',
            zIndex: 40,
          }}
        >
          <div className="fe-docs-menu-heading">{t('heading')}</div>
          {DOC_ITEMS.map((item) => (
            <button
              key={item.labelKey}
              type="button"
              className="fe-docs-menu-item"
              role="menuitem"
            >
              <span className="fe-docs-menu-item-icon">
                <i className={item.icon} aria-hidden />
              </span>
              <span className="fe-docs-menu-item-body">
                <span className="fe-docs-menu-item-label">
                  {t(item.labelKey)}
                </span>
                <span className="fe-docs-menu-item-sub">{t(item.subKey)}</span>
              </span>
              <i
                className="pi pi-arrow-up-right fe-docs-menu-item-arrow"
                aria-hidden
              />
            </button>
          ))}
          <div className="fe-docs-menu-footer">
            <Button
              text
              size="small"
              icon="pi pi-comment"
              label={t('contactSupport')}
              className="fe-docs-menu-support"
            />
          </div>
        </div>
      )}
    </div>
  );
}
