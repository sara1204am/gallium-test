'use client';

// Form Engine — Editor in-modal CatalogPicker (R4).
//
// Replaces the standalone Catalogs route + screen. Opened from the Basics tab
// when a `select` / `multiselect` / `radio` field needs a choice list. Two
// tabs:
//   1) Library — search + grid of the project's catalogs (filtered by the
//      form's componentId) with a live option preview on the right.
//   2) Create  — a minimal "name + description + one option per line" form
//      that mints a new catalog via `useCreateCatalog()` and immediately binds
//      it to the field.
//
// Picking a catalog calls `onPick({ code, name })` where `code` is the
// catalog's stable `uid` (or `id` fallback) — the same value `BasicsTab`
// writes to `field.catalogCode`.

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { SelectButton } from 'primereact/selectbutton';
import {
  useCatalogs,
  useCreateCatalog,
} from '../hooks/useFormEngine';
import type {
  FormEngineCatalog,
  FormEngineCatalogOption,
} from '@/lib/api/form-engine';

export interface CatalogPick {
  /** Catalog `code` written to `field.catalogCode` (uid ?? id). */
  code: string;
  /** Catalog display name (used in the binding chip). */
  name: string;
}

export interface CatalogPickerProps {
  open: boolean;
  /** Restrict the catalog list to a component, or null for the project scope. */
  componentId: string | null;
  /** Project default language — used for option-label resolution in the preview. */
  defaultLanguage: string;
  /** The currently bound catalog code (if any), to seed the selection. */
  currentCode?: string | null;
  /** The field type the picker was opened for, drives the render-as toggle. */
  fieldType: 'select' | 'multiselect' | 'radio';
  onPick: (pick: CatalogPick) => void;
  onClose: () => void;
}

type PickerTab = 'library' | 'create';
type RenderAs = 'select' | 'multiselect' | 'radio';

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
    <Dialog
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
      draggable={false}
      resizable={false}
      className="fe-ed-cp-dialog"
      style={{ width: 'min(1080px, 96vw)', height: 'min(720px, 90vh)' }}
      contentStyle={{ padding: 0, display: 'flex', flexDirection: 'column' }}
    >
      {/* PrimeReact's Dialog portals its body to <body>, so we wrap the picker
       * contents in `.fe-scope` to keep the `.fe-scope`-prefixed editor styles
       * (cards, grid, preview pane) applying inside the portaled subtree. */}
      <div className="fe-scope fe-ed-cp-root">
        <div className="fe-ed-cp-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'library'}
            className={`fe-ed-tab${tab === 'library' ? ' is-active' : ''}`}
            onClick={() => setTab('library')}
          >
            <i className="pi pi-th-large" aria-hidden style={{ fontSize: 12 }} />
            {t('tabLibrary')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'create'}
            className={`fe-ed-tab${tab === 'create' ? ' is-active' : ''}`}
            onClick={() => setTab('create')}
          >
            <i className="pi pi-plus-circle" aria-hidden style={{ fontSize: 12 }} />
            {t('tabCreate')}
          </button>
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
    </Dialog>
  );
}

// ─── Tab 1: Library ─────────────────────────────────────────────────────────

interface LibraryTabProps {
  componentId: string | null;
  defaultLanguage: string;
  currentCode: string | null;
  fieldType: RenderAs;
  onPick: (pick: CatalogPick) => void;
}

function LibraryTab({
  componentId,
  defaultLanguage,
  currentCode,
  fieldType,
  onPick,
}: LibraryTabProps) {
  const t = useTranslations('formEngine.editor.catalogPicker');
  const query = useCatalogs(componentId ?? undefined);
  const [search, setSearch] = useState('');
  const [selectedCode, setSelectedCode] = useState<string | null>(
    currentCode ?? null,
  );

  // Seed selection from currentCode when the list first loads, but only if the
  // user hasn't moved the selection themselves yet.
  useEffect(() => {
    if (selectedCode != null) return;
    const first = query.data?.[0];
    if (first) setSelectedCode(catalogCode(first));
  }, [query.data, selectedCode]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = query.data ?? [];
    if (!q) return list;
    return list.filter((c) => c.name.toLowerCase().includes(q));
  }, [query.data, search]);

  const selected =
    filtered.find((c) => catalogCode(c) === selectedCode) ?? filtered[0] ?? null;

  if (query.isLoading) {
    return (
      <div className="fe-ed-empty" style={{ flex: 1 }}>
        <i className="pi pi-spinner pi-spin" aria-hidden />
        <span className="fe-ed-empty-text">{t('loading')}</span>
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="fe-ed-empty" style={{ flex: 1 }}>
        <i className="pi pi-exclamation-triangle" aria-hidden />
        <span className="fe-ed-empty-text">{t('loadError')}</span>
      </div>
    );
  }
  if ((query.data ?? []).length === 0) {
    return (
      <div className="fe-ed-empty" style={{ flex: 1 }}>
        <i className="pi pi-tag" aria-hidden />
        <span className="fe-ed-empty-text">{t('emptyLibrary')}</span>
      </div>
    );
  }

  return (
    <div className="fe-ed-cp-library">
      <div className="fe-ed-cp-search-bar">
        <div className="fe-ed-search" style={{ width: 320 }}>
          <i className="pi pi-search fe-ed-search-icon" aria-hidden />
          <InputText
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('search')}
            aria-label={t('search')}
          />
        </div>
      </div>

      <div className="fe-ed-cp-split">
        <ul className="fe-ed-cp-grid" role="listbox" aria-label={t('tabLibrary')}>
          {filtered.length === 0 && (
            <li className="fe-ed-empty" style={{ gridColumn: '1 / -1' }}>
              <i className="pi pi-search" aria-hidden />
              <span className="fe-ed-empty-text">{t('searchEmpty')}</span>
            </li>
          )}
          {filtered.map((c) => {
            const code = catalogCode(c);
            const isSelected = code === catalogCode(selected ?? c) && selected?.id === c.id;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`fe-ed-cp-card${isSelected ? ' is-selected' : ''}`}
                  onClick={() => setSelectedCode(code)}
                  onDoubleClick={() => onPick({ code, name: c.name })}
                >
                  <span className="fe-ed-cp-card-icon">
                    <i className="pi pi-tag" aria-hidden />
                  </span>
                  <span className="fe-ed-cp-card-name">{c.name}</span>
                  <span className="fe-ed-cp-card-meta">
                    {t('catalogOptionsCount', { count: c.options.length })}
                  </span>
                  <span className="fe-ed-cp-card-chips">
                    {c.options.slice(0, 4).map((o, idx) => (
                      <span key={idx} className="fe-ed-cp-card-chip">
                        {renderOptionLabel(o, defaultLanguage)}
                      </span>
                    ))}
                    {c.options.length > 4 && (
                      <span className="fe-ed-cp-card-chip is-more">
                        +{c.options.length - 4}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <CatalogDetail
          catalog={selected}
          defaultLanguage={defaultLanguage}
          fieldType={fieldType}
          onPick={onPick}
        />
      </div>
    </div>
  );
}

function CatalogDetail({
  catalog,
  defaultLanguage,
  fieldType,
  onPick,
}: {
  catalog: FormEngineCatalog | null;
  defaultLanguage: string;
  fieldType: RenderAs;
  onPick: (pick: CatalogPick) => void;
}) {
  const t = useTranslations('formEngine.editor.catalogPicker');
  const [renderAs, setRenderAs] = useState<RenderAs>(fieldType);

  useEffect(() => {
    setRenderAs(fieldType);
  }, [fieldType, catalog?.id]);

  if (!catalog) {
    return (
      <aside className="fe-ed-cp-detail">
        <div className="fe-ed-empty" style={{ flex: 1 }}>
          <i className="pi pi-info-circle" aria-hidden />
          <span className="fe-ed-empty-text">{t('selectHint')}</span>
        </div>
      </aside>
    );
  }

  const code = catalogCode(catalog);
  const options = catalog.options;

  return (
    <aside className="fe-ed-cp-detail">
      <div className="fe-ed-cp-detail-head">
        <div className="fe-ed-cp-detail-title">{catalog.title || catalog.name}</div>
        {catalog.description && (
          <div className="fe-ed-cp-detail-desc">{catalog.description}</div>
        )}
      </div>

      <div className="fe-ed-cp-detail-section">
        <div className="fe-ed-cp-detail-section-head">
          <span className="fe-ed-cp-detail-section-title">
            {t('previewTitle')}
          </span>
          <SelectButton
            value={renderAs}
            options={[
              { label: t('renderSelect'), value: 'select' },
              { label: t('renderMulti'), value: 'multiselect' },
              { label: t('renderRadio'), value: 'radio' },
            ]}
            onChange={(e) => e.value && setRenderAs(e.value as RenderAs)}
            aria-label={t('previewTitle')}
          />
        </div>
        <div className="fe-ed-cp-preview-box">
          <RenderPreview
            options={options}
            renderAs={renderAs}
            defaultLanguage={defaultLanguage}
          />
        </div>
      </div>

      <div className="fe-ed-cp-detail-section is-list">
        <div className="fe-ed-cp-detail-section-title">
          {t('allOptions', { count: options.length })}
        </div>
        <ul className="fe-ed-cp-option-list">
          {options.map((o, idx) => (
            <li key={`${o.value}-${idx}`} className="fe-ed-cp-option-row">
              <span className="fe-ed-cp-option-value">{o.value}</span>
              <span className="fe-ed-cp-option-label">
                {renderOptionLabel(o, defaultLanguage)}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="fe-ed-cp-detail-footer">
        <Button
          type="button"
          label={t('use')}
          icon="pi pi-check"
          onClick={() => onPick({ code, name: catalog.name })}
        />
      </div>
    </aside>
  );
}

function RenderPreview({
  options,
  renderAs,
  defaultLanguage,
}: {
  options: FormEngineCatalogOption[];
  renderAs: RenderAs;
  defaultLanguage: string;
}) {
  const sample = options.slice(0, 5);
  if (renderAs === 'select') {
    return (
      <div className="fe-ed-cp-preview-select">
        <span>{renderOptionLabel(sample[0] ?? { value: '', label: '' }, defaultLanguage)}</span>
        <i className="pi pi-chevron-down" aria-hidden />
      </div>
    );
  }
  if (renderAs === 'multiselect') {
    return (
      <div className="fe-ed-cp-preview-multi">
        {sample.slice(0, 2).map((o, idx) => (
          <span key={idx} className="fe-ed-cp-preview-chip">
            {renderOptionLabel(o, defaultLanguage)}
            <i className="pi pi-times" aria-hidden />
          </span>
        ))}
      </div>
    );
  }
  // radio
  return (
    <ul className="fe-ed-cp-preview-radio">
      {sample.map((o, idx) => (
        <li key={idx}>
          <span
            className={`fe-ed-cp-radio-dot${idx === 0 ? ' is-on' : ''}`}
            aria-hidden
          />
          <span>{renderOptionLabel(o, defaultLanguage)}</span>
        </li>
      ))}
    </ul>
  );
}

// ─── Tab 2: Create ──────────────────────────────────────────────────────────

interface CreateTabProps {
  componentId: string | null;
  defaultLanguage: string;
  onPick: (pick: CatalogPick) => void;
}

function CreateTab({ componentId, defaultLanguage, onPick }: CreateTabProps) {
  const t = useTranslations('formEngine.editor.catalogPicker');
  const create = useCreateCatalog();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [optionsText, setOptionsText] = useState('yes|Yes\nno|No');
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo(() => parseOptionsText(optionsText, defaultLanguage), [
    optionsText,
    defaultLanguage,
  ]);
  const canSave = name.trim().length > 0 && parsed.length > 0;

  function handleSave() {
    setError(null);
    create.mutate(
      {
        name: name.trim(),
        description: description.trim() || undefined,
        options: parsed,
        componentId: componentId ?? null,
      },
      {
        onSuccess: (cat) => {
          onPick({ code: catalogCode(cat), name: cat.name });
        },
        onError: () => setError(t('createError')),
      },
    );
  }

  return (
    <div className="fe-ed-cp-create">
      <div className="fe-ed-cp-create-form">
        <div className="fe-ed-field">
          <label className="fe-ed-field-label" htmlFor="fe-ed-cp-create-name">
            {t('createNameLabel')}
          </label>
          <InputText
            id="fe-ed-cp-create-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('createNamePlaceholder')}
            className="w-full"
          />
        </div>

        <div className="fe-ed-field">
          <label className="fe-ed-field-label" htmlFor="fe-ed-cp-create-desc">
            {t('createDescriptionLabel')}
          </label>
          <InputTextarea
            id="fe-ed-cp-create-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('createDescriptionPlaceholder')}
            rows={2}
            autoResize
            className="w-full"
          />
        </div>

        <div className="fe-ed-field">
          <label className="fe-ed-field-label" htmlFor="fe-ed-cp-create-opts">
            {t('createOptionsLabel')}
          </label>
          <InputTextarea
            id="fe-ed-cp-create-opts"
            value={optionsText}
            onChange={(e) => setOptionsText(e.target.value)}
            placeholder={t('createOptionsPlaceholder')}
            rows={8}
            className="w-full fe-ed-cp-create-opts"
            spellCheck={false}
          />
          <p className="fe-ed-field-hint">{t('createOptionsHint')}</p>
          {parsed.length === 0 && (
            <p className="fe-ed-field-hint" style={{ color: 'var(--fe-bad)' }}>
              {t('createOptionsEmpty')}
            </p>
          )}
        </div>

        {error && (
          <div
            className="fe-ed-empty"
            style={{ padding: 10, color: 'var(--fe-bad)' }}
          >
            <i className="pi pi-exclamation-triangle" aria-hidden />
            <span className="fe-ed-empty-text">{error}</span>
          </div>
        )}
      </div>

      <aside className="fe-ed-cp-create-preview">
        <div className="fe-ed-cp-detail-section-title" style={{ marginBottom: 8 }}>
          {t('allOptions', { count: parsed.length })}
        </div>
        <ul className="fe-ed-cp-option-list">
          {parsed.map((o, idx) => (
            <li key={`${o.value}-${idx}`} className="fe-ed-cp-option-row">
              <span className="fe-ed-cp-option-value">{o.value}</span>
              <span className="fe-ed-cp-option-label">
                {renderOptionLabel(o, defaultLanguage)}
              </span>
            </li>
          ))}
        </ul>
        <div className="fe-ed-cp-detail-footer">
          <Button
            type="button"
            icon="pi pi-save"
            label={create.isPending ? t('creating') : t('create')}
            disabled={!canSave || create.isPending}
            loading={create.isPending}
            onClick={handleSave}
          />
        </div>
      </aside>
    </div>
  );
}

// ─── helpers ────────────────────────────────────────────────────────────────

/** Stable catalog code we write to `field.catalogCode` (uid first, id fallback). */
function catalogCode(c: FormEngineCatalog): string {
  return c.uid ?? c.id;
}

/** Resolve an option's display label honoring per-language objects. */
function renderOptionLabel(
  option: { value: string; label: FormEngineCatalogOption['label'] },
  lang: string,
): string {
  const l = option.label;
  if (typeof l === 'string') return l || option.value;
  if (l && typeof l === 'object') {
    if (typeof l[lang] === 'string' && l[lang]) return l[lang];
    const first = Object.values(l).find((v) => typeof v === 'string' && v);
    if (typeof first === 'string') return first;
  }
  return option.value;
}

/**
 * Parse a `value|label` list. Each non-empty line is one option; a label of
 * `"label-only"` becomes both value (slugged) and label. The label is stored
 * as a per-language map keyed by `defaultLanguage` so it round-trips with the
 * rest of the editor.
 */
function parseOptionsText(
  text: string,
  defaultLang: string,
): FormEngineCatalogOption[] {
  const out: FormEngineCatalogOption[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const [rawValue, ...rest] = line.split('|');
    const labelText = rest.join('|').trim();
    const value = (rawValue ?? '').trim();
    if (!value) continue;
    const label = labelText || value;
    out.push({ value, label: { [defaultLang]: label } });
  }
  return out;
}
