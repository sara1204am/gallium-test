'use client';

// Form Engine — Workbench "+ Add form" dropdown menu.
//
// Popover-style menu that the Workbench toolbar's primary "+ Add form" button
// opens. Faithful port of the prototype's `AddFormMenu`
// (tmp/form_engine/src/workbench.jsx:278-325): three items rendered as icon
// tile + bold label + 12px sub. The first ("Upload a document") is accent-tinted
// for visual primacy. Closes on outside-click + Escape — same pattern as
// `DocsDropdown.tsx`. The parent owns the open state and the three handlers.

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';

export interface AddFormMenuProps {
  onClose: () => void;
  onUpload: () => void;
  onBlank: () => void;
  onTemplate: () => void;
}

interface MenuItem {
  key: 'upload' | 'blank' | 'template';
  icon: string;
  labelKey: string;
  subKey: string;
  onClick: () => void;
  primary?: boolean;
}

export function AddFormMenu({
  onClose,
  onUpload,
  onBlank,
  onTemplate,
}: AddFormMenuProps) {
  const t = useTranslations('formEngine.workbench.addForm');
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click / Escape. Mirrors `DocsDropdown.tsx`.
  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const items: MenuItem[] = [
    {
      key: 'upload',
      icon: 'pi pi-cloud-upload',
      labelKey: 'uploadLabel',
      subKey: 'uploadSub',
      onClick: onUpload,
      primary: true,
    },
    {
      key: 'blank',
      icon: 'pi pi-file-plus',
      labelKey: 'blankLabel',
      subKey: 'blankSub',
      onClick: onBlank,
    },
    {
      key: 'template',
      icon: 'pi pi-objects-column',
      labelKey: 'templateLabel',
      subKey: 'templateSub',
      onClick: onTemplate,
    },
  ];

  return (
    <div
      ref={ref}
      className="fe-wb-addmenu scale-in"
      role="menu"
      aria-label={t('label')}
    >
      {items.map((it) => (
        <button
          key={it.key}
          type="button"
          role="menuitem"
          className={`fe-wb-addmenu-item${it.primary ? ' is-primary' : ''}`}
          onClick={it.onClick}
        >
          <span className="fe-wb-addmenu-tile" aria-hidden>
            <i className={it.icon} />
          </span>
          <span className="fe-wb-addmenu-body">
            <span className="fe-wb-addmenu-label">{t(it.labelKey)}</span>
            <span className="fe-wb-addmenu-sub">{t(it.subKey)}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
