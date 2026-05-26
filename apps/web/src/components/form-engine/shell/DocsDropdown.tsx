'use client';

// Form Engine — DocsDropdown (header action).
//
// A "Docs" ghost button that opens a 320px menu of documentation shortcuts.
// Each item closes the dropdown and launches `DocsModal` with the article
// for that doc key. The 6 keys (`gettingStarted`, `fieldTypes`, `expressions`,
// `catalogs`, `aiTools`, `publishing`) are defined in `DOC_ITEMS`. Closes the
// dropdown on outside click / Escape.

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { DocsModal, type DocsTopic } from './DocsModal';

interface DocItem {
  icon: string;
  topic: DocsTopic;
  labelKey: string;
  subKey: string;
}

const DOC_ITEMS: DocItem[] = [
  {
    icon: 'pi pi-book',
    topic: 'gettingStarted',
    labelKey: 'gettingStarted',
    subKey: 'gettingStartedSub',
  },
  {
    icon: 'pi pi-th-large',
    topic: 'fieldTypes',
    labelKey: 'fieldTypes',
    subKey: 'fieldTypesSub',
  },
  {
    icon: 'pi pi-code',
    topic: 'expressions',
    labelKey: 'expressions',
    subKey: 'expressionsSub',
  },
  {
    icon: 'pi pi-tags',
    topic: 'catalogs',
    labelKey: 'catalogs',
    subKey: 'catalogsSub',
  },
  {
    icon: 'pi pi-sparkles',
    topic: 'aiTools',
    labelKey: 'aiTools',
    subKey: 'aiToolsSub',
  },
  {
    icon: 'pi pi-cloud-upload',
    topic: 'publishing',
    labelKey: 'publishing',
    subKey: 'publishingSub',
  },
];

export function DocsDropdown() {
  const t = useTranslations('formEngine.docs');
  const [open, setOpen] = useState(false);
  const [activeTopic, setActiveTopic] = useState<DocsTopic | null>(null);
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

  function openTopic(topic: DocsTopic) {
    setOpen(false);
    setActiveTopic(topic);
  }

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
            <Button
              key={item.topic}
              type="button"
              text
              className="fe-docs-menu-item"
              role="menuitem"
              onClick={() => openTopic(item.topic)}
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
            </Button>
          ))}
        </div>
      )}
      <DocsModal
        open={activeTopic !== null}
        topic={activeTopic ?? 'gettingStarted'}
        onClose={() => setActiveTopic(null)}
      />
    </div>
  );
}
