'use client';

// Form Engine — Editor in-modal CatalogPicker (R4 + system-catalogs follow-up).
//
// Opened from the Basics tab when a `select` / `multiselect` / `radio` field
// needs a choice list. Two tabs:
//   1) Library — lists BOTH the project-scoped Form-Engine catalogs (via
//      `useCatalogs(componentId)` over `/api/form-engine/catalogs`) AND the
//      system-shared catalogs (via `listCatalogs()` over `/api/catalogs`,
//      the same endpoint the standalone `/admin/catalogs` workbench uses).
//      Results are de-duplicated by `code` (project rows win on collision)
//      and rendered as two grouped sections ("Project catalogs" / "System
//      catalogs"). The search box filters across both groups by name.
//   2) Create — a minimal "name + description + one option per line" form
//      that mints a new project catalog via `useCreateCatalog()` and
//      immediately binds it to the field.
//
// Picking a catalog calls `onPick({ code, name })` where `code` is:
//   • for project catalogs: the catalog's stable `uid` (or `id` fallback)
//   • for system catalogs:  the catalog's DB `code` (the slug)
// — i.e. exactly the value the runtime resolver matches `catalog.code`
// against in `loadCatalogs`. The standalone workbench writes `code` directly,
// publishing writes `slugify(name)`; project catalogs use `code = "fe-<uid>"`
// internally but the `catalogSlugMap` in `package-builder.service` rewrites
// the bound `uid` → catalog `code` at publish time. Either way the resolver
// reads the unified `catalog` table, so system catalogs resolve out of the box.
//
// This file is the public entry. The tab bodies, group/detail/preview
// sub-components and pure helpers live in `./catalog-picker/*` — see that
// folder's modules. The named exports below (`CatalogPicker`, `CatalogPick`,
// `CatalogPickerProps`) are the stable public API.

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { Button } from 'primereact/button';
import { LibraryTab } from './catalog-picker/LibraryTab';
import { CreateTab } from './catalog-picker/CreateTab';
import type { PickerTab } from './catalog-picker/types';

import type { CatalogPickerProps } from './catalog-picker/types';

export type {
  CatalogPick,
  CatalogPickerProps,
} from './catalog-picker/types';

export function CatalogPicker({
  open,
  componentId,
  defaultLanguage,
  currentCode,
  fieldType,
  onPick,
  onClose,
}: CatalogPickerProps) {
  const t = useTranslations('formEngine.editor.catalogPicker');
  const [tab, setTab] = useState<PickerTab>('library');

  // Reset to the library tab whenever the modal re-opens.
  useEffect(() => {
    if (open) setTab('library');
  }, [open]);

  return (
    <AppDialog
      visible={open}
      onHide={onClose}
      header={
        <div className="fe-scope">
          <div className="fe-ed-cp-header">
            <span className="fe-ed-cp-header-icon">
              <i className="pi pi-tag" aria-hidden />
            </span>
            <div className="fe-ed-cp-header-text">
              <div className="fe-ed-cp-title">{t('title')}</div>
              <div className="fe-ed-cp-subtitle">{t('subtitle')}</div>
            </div>
          </div>
        </div>
      }
      modal
      className="fe-ed-cp-dialog"
      style={{ width: 'min(1080px, 96vw)', height: 'min(720px, 90vh)' }}
      contentStyle={{ padding: 0, display: 'flex', flexDirection: 'column' }}
    >
      {/* PrimeReact's Dialog portals its body to <body>, so we wrap the picker
       * contents in `.fe-scope` to keep the `.fe-scope`-prefixed editor styles
       * (cards, grid, preview pane) applying inside the portaled subtree. */}
      <div className="fe-scope fe-ed-cp-root">
        <div className="fe-ed-cp-tabs" role="tablist">
          <Button
            type="button"
            text
            role="tab"
            aria-selected={tab === 'library'}
            className={`fe-ed-tab${tab === 'library' ? ' is-active' : ''}`}
            onClick={() => setTab('library')}
          >
            <i className="pi pi-th-large" aria-hidden style={{ fontSize: 12 }} />
            {t('tabLibrary')}
          </Button>
          <Button
            type="button"
            text
            role="tab"
            aria-selected={tab === 'create'}
            className={`fe-ed-tab${tab === 'create' ? ' is-active' : ''}`}
            onClick={() => setTab('create')}
          >
            <i className="pi pi-plus-circle" aria-hidden style={{ fontSize: 12 }} />
            {t('tabCreate')}
          </Button>
        </div>

        <div className="fe-ed-cp-body">
          {tab === 'library' ? (
            <LibraryTab
              componentId={componentId}
              defaultLanguage={defaultLanguage}
              currentCode={currentCode ?? null}
              fieldType={fieldType}
              onPick={onPick}
            />
          ) : (
            <CreateTab
              componentId={componentId}
              defaultLanguage={defaultLanguage}
              onPick={onPick}
            />
          )}
        </div>
      </div>
    </AppDialog>
  );
}
