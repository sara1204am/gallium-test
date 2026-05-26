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

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Dropdown } from 'primereact/dropdown';
import { MultiSelect } from 'primereact/multiselect';
import { RadioButton } from 'primereact/radiobutton';
import { SelectButton } from 'primereact/selectbutton';
import {
  useCatalogs,
  useCreateCatalog,
} from '../hooks/useFormEngine';
import type {
  FormEngineCatalog,
  FormEngineCatalogOption,
} from '@/lib/api/form-engine';
import {
  listCatalogs as listSystemCatalogs,
  listItems as listSystemCatalogItems,
  type CatalogItemRow as SystemCatalogItemRow,
} from '@/lib/api/catalog';

export interface CatalogPick {
  /** Catalog `code` written to `field.catalogCode` (project: uid ?? id, system: code). */
  code: string;
  /** Catalog display name (used in the binding chip). */
  name: string;
}

export interface CatalogPickerProps {
  open: boolean;
  /** Restrict the project catalog list to a component, or null for the project scope. */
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
type CatalogSource = 'project' | 'system';

/** Unified DTO the library tab + preview operate over. */
interface UnifiedCatalog {
  /** Source-namespaced React key (`project:<id>` / `system:<id>`). */
  rowKey: string;
  /** Value written to `field.catalogCode` when the user picks this catalog. */
  code: string;
  /** Internal id (project FE catalog `id` or system `catalog.id`). */
  id: string;
  /** Display name. */
  name: string;
  /** Optional description. */
  description: string;
  /** Optional title override (project catalogs). */
  title: string | null;
  /** Total item count (used by the eyebrow count + card meta). */
  optionCount: number;
  /** Options for the preview, when already known (project catalogs). */
  options: FormEngineCatalogOption[] | null;
  /** Source bucket. */
  source: CatalogSource;
}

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
  const projectQuery = useCatalogs(componentId ?? undefined);
  const systemQuery = useQuery({
    queryKey: ['catalogs', 'system', 'list'],
    queryFn: listSystemCatalogs,
  });
  const [search, setSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  // Project rows → unified, de-duplicated by `code` (project wins on collision).
  const projectRows: UnifiedCatalog[] = useMemo(() => {
    const list = projectQuery.data ?? [];
    return list.map((c) => ({
      rowKey: `project:${c.id}`,
      code: projectCatalogCode(c),
      id: c.id,
      name: c.name,
      description: c.description ?? '',
      title: c.title ?? null,
      optionCount: c.options.length,
      options: c.options,
      source: 'project',
    }));
  }, [projectQuery.data]);

  const systemRows: UnifiedCatalog[] = useMemo(() => {
    const list = systemQuery.data ?? [];
    const projectCodes = new Set(projectRows.map((r) => r.code));
    return list
      .filter((c) => !c.softDelete)
      .filter((c) => !projectCodes.has(c.code))
      .map((c) => ({
        rowKey: `system:${c.id}`,
        code: c.code,
        id: c.id,
        name: c.name ?? c.code,
        description: c.description ?? '',
        title: null,
        // System catalogs only return metadata here — options load lazily.
        optionCount: c._count?.items ?? 0,
        options: null,
        source: 'system',
      }));
  }, [systemQuery.data, projectRows]);

  // Seed the selection from `currentCode` once both sources have settled.
  useEffect(() => {
    if (selectedKey != null) return;
    const all = [...projectRows, ...systemRows];
    if (currentCode != null) {
      const match = all.find((r) => r.code === currentCode);
      if (match) {
        setSelectedKey(match.rowKey);
        return;
      }
    }
    const first = all[0];
    if (first) setSelectedKey(first.rowKey);
  }, [projectRows, systemRows, currentCode, selectedKey]);

  // Search-filter both groups by name.
  const { filteredProject, filteredSystem } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filt = (rows: UnifiedCatalog[]) =>
      q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;
    return {
      filteredProject: filt(projectRows),
      filteredSystem: filt(systemRows),
    };
  }, [projectRows, systemRows, search]);

  const allFiltered = useMemo(
    () => [...filteredProject, ...filteredSystem],
    [filteredProject, filteredSystem],
  );

  const selected =
    allFiltered.find((r) => r.rowKey === selectedKey) ?? allFiltered[0] ?? null;

  const isLoading = projectQuery.isLoading || systemQuery.isLoading;
  const isError = projectQuery.isError && systemQuery.isError;
  const totalRows = projectRows.length + systemRows.length;

  if (isLoading) {
    return (
      <div className="fe-ed-empty" style={{ flex: 1 }}>
        <i className="pi pi-spinner pi-spin" aria-hidden />
        <span className="fe-ed-empty-text">{t('loading')}</span>
      </div>
    );
  }
  if (isError) {
    return (
      <div className="fe-ed-empty" style={{ flex: 1 }}>
        <i className="pi pi-exclamation-triangle" aria-hidden />
        <span className="fe-ed-empty-text">{t('loadError')}</span>
      </div>
    );
  }
  if (totalRows === 0) {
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
        <div
          className="fe-ed-cp-groups"
          role="listbox"
          aria-label={t('tabLibrary')}
        >
          {allFiltered.length === 0 && (
            <div className="fe-ed-empty">
              <i className="pi pi-search" aria-hidden />
              <span className="fe-ed-empty-text">{t('searchEmpty')}</span>
            </div>
          )}

          {filteredProject.length > 0 && (
            <CatalogGroup
              label={t('groupProject')}
              count={filteredProject.length}
              rows={filteredProject}
              selectedKey={selected?.rowKey ?? null}
              defaultLanguage={defaultLanguage}
              onSelect={setSelectedKey}
              onPick={onPick}
            />
          )}

          {filteredSystem.length > 0 && (
            <CatalogGroup
              label={t('groupSystem')}
              count={filteredSystem.length}
              rows={filteredSystem}
              selectedKey={selected?.rowKey ?? null}
              defaultLanguage={defaultLanguage}
              onSelect={setSelectedKey}
              onPick={onPick}
            />
          )}
        </div>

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

interface CatalogGroupProps {
  label: string;
  count: number;
  rows: UnifiedCatalog[];
  selectedKey: string | null;
  defaultLanguage: string;
  onSelect: (rowKey: string) => void;
  onPick: (pick: CatalogPick) => void;
}

function CatalogGroup({
  label,
  count,
  rows,
  selectedKey,
  defaultLanguage,
  onSelect,
  onPick,
}: CatalogGroupProps) {
  const t = useTranslations('formEngine.editor.catalogPicker');
  return (
    <section className="fe-ed-cp-group">
      <header className="fe-ed-cp-group-head">
        <span className="fe-ed-cp-group-label">{label}</span>
        <span className="fe-ed-cp-group-count">{count}</span>
        <span className="fe-ed-cp-group-rule" aria-hidden />
      </header>
      <ul className="fe-ed-cp-grid">
        {rows.map((row) => {
          const isSelected = row.rowKey === selectedKey;
          return (
            <li key={row.rowKey}>
              {/*
                * Catalog card: a large clickable surface that carries multiple
                * nested visual rows (icon, name, meta line, chip strip). PR
                * `Button` enforces a single flex row that fights the card
                * layout, so we keep a native `<button>` with `role="option"`
                * and `aria-selected` for the listbox semantics the parent
                * provides.
                */}
              {/* biome-ignore lint/a11y/useSemanticElements: native button is the correct role; we add role="option" because the parent is a listbox. */}
              <button
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`fe-ed-cp-card${isSelected ? ' is-selected' : ''}`}
                onClick={() => onSelect(row.rowKey)}
                onDoubleClick={() => onPick({ code: row.code, name: row.name })}
              >
                <span className="fe-ed-cp-card-icon">
                  <i
                    className={
                      row.source === 'system'
                        ? 'pi pi-database'
                        : 'pi pi-tag'
                    }
                    aria-hidden
                  />
                </span>
                <span className="fe-ed-cp-card-name">{row.name}</span>
                <span className="fe-ed-cp-card-meta">
                  {t('catalogOptionsCount', { count: row.optionCount })}
                </span>
                {row.options && row.options.length > 0 && (
                  <span className="fe-ed-cp-card-chips">
                    {row.options.slice(0, 4).map((o, idx) => (
                      <span key={idx} className="fe-ed-cp-card-chip">
                        {renderOptionLabel(o, defaultLanguage)}
                      </span>
                    ))}
                    {row.options.length > 4 && (
                      <span className="fe-ed-cp-card-chip is-more">
                        +{row.options.length - 4}
                      </span>
                    )}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Local state shape for the live-preview demo controls. */
interface PreviewDemoState {
  select?: string;
  multi?: string[];
  radio?: string;
}

const EMPTY_PREVIEW: PreviewDemoState = {};

function CatalogDetail({
  catalog,
  defaultLanguage,
  fieldType,
  onPick,
}: {
  catalog: UnifiedCatalog | null;
  defaultLanguage: string;
  fieldType: RenderAs;
  onPick: (pick: CatalogPick) => void;
}) {
  const t = useTranslations('formEngine.editor.catalogPicker');
  const [renderAs, setRenderAs] = useState<RenderAs>(fieldType);
  const [demo, setDemo] = useState<PreviewDemoState>(EMPTY_PREVIEW);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    setRenderAs(fieldType);
  }, [fieldType, catalog?.rowKey]);

  // Reset the demo controls and collapse the disclosure when the user picks a
  // different catalog — the previously selected values do not apply to a new
  // option set.
  useEffect(() => {
    setDemo(EMPTY_PREVIEW);
    setShowAll(false);
  }, [catalog?.rowKey]);

  // Lazy-load system catalog items when the user selects a system row.
  const itemsQuery = useQuery({
    queryKey: ['catalogs', 'system', 'items', catalog?.id ?? ''],
    queryFn: () => listSystemCatalogItems(catalog!.id, { activeOnly: true }),
    enabled: catalog != null && catalog.source === 'system',
  });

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

  const options: FormEngineCatalogOption[] =
    catalog.options ??
    (itemsQuery.data ? systemItemsToOptions(itemsQuery.data) : []);

  const loadingOptions = catalog.source === 'system' && itemsQuery.isLoading;

  return (
    <aside className="fe-ed-cp-detail">
      <div className="fe-ed-cp-detail-head">
        <div className="fe-ed-cp-detail-title">
          {catalog.title || catalog.name}
        </div>
        {catalog.description && (
          <div className="fe-ed-cp-detail-desc">{catalog.description}</div>
        )}
      </div>

      <div className="fe-ed-cp-detail-section">
        <div className="fe-ed-cp-detail-section-head">
          <span className="fe-ed-cp-detail-section-title">
            {t('previewTitle')}
          </span>
          <SegmentedRenderToggle
            value={renderAs}
            onChange={setRenderAs}
            labels={{
              select: t('renderSelect'),
              multiselect: t('renderMulti'),
              radio: t('renderRadio'),
            }}
            ariaLabel={t('previewTitle')}
          />
        </div>
        <div className="fe-ed-cp-preview-box">
          {loadingOptions ? (
            <div className="fe-ed-empty" style={{ padding: 8 }}>
              <i className="pi pi-spinner pi-spin" aria-hidden />
              <span className="fe-ed-empty-text">{t('loading')}</span>
            </div>
          ) : (
            <RenderPreview
              options={options}
              renderAs={renderAs}
              defaultLanguage={defaultLanguage}
              demo={demo}
              onDemoChange={setDemo}
              selectPlaceholder={t('previewPlaceholderSelect')}
            />
          )}
        </div>
      </div>

      <div className="fe-ed-cp-detail-section is-list">
        <OptionsDisclosure
          options={options}
          defaultLanguage={defaultLanguage}
          open={showAll}
          onToggle={() => setShowAll((v) => !v)}
        />
      </div>

      <div className="fe-ed-cp-detail-footer">
        <Button
          type="button"
          label={t('use')}
          icon="pi pi-check"
          onClick={() => onPick({ code: catalog.code, name: catalog.name })}
        />
      </div>
    </aside>
  );
}

/**
 * Collapsible "Show all options (N)" disclosure used in both the Library tab
 * (catalog detail pane) and the Create tab (live-built preview). Renders the
 * option list inline once expanded, without an internal scroll container — the
 * enclosing pane scrolls if needed.
 */
function OptionsDisclosure({
  options,
  defaultLanguage,
  open,
  onToggle,
}: {
  options: FormEngineCatalogOption[];
  defaultLanguage: string;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations('formEngine.editor.catalogPicker');
  return (
    <>
      <Button
        type="button"
        text
        size="small"
        className="fe-ed-cp-disclosure-toggle"
        aria-expanded={open}
        onClick={onToggle}
        icon={`pi ${open ? 'pi-chevron-up' : 'pi-chevron-down'}`}
        label={
          open
            ? t('hideAllOptions')
            : t('showAllOptions', { count: options.length })
        }
      />
      {open && (
        <div className="fe-ed-cp-disclosure-body">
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
      )}
    </>
  );
}

// Compact segmented control — uses PrimeReact `SelectButton` for keyboard,
// focus-ring and `role="group"` + `role="button"` semantics, with a
// `.fe-ed-cp-segmented` className override pinning the visual to the
// prototype's compact pill row (token-driven). The pill chrome lives in
// `editor.css` under the `.fe-ed-cp-segmented` selector.
function SegmentedRenderToggle({
  value,
  onChange,
  labels,
  ariaLabel,
}: {
  value: RenderAs;
  onChange: (next: RenderAs) => void;
  labels: { select: string; multiselect: string; radio: string };
  ariaLabel: string;
}) {
  const options: Array<{ value: RenderAs; label: string }> = [
    { value: 'select', label: labels.select },
    { value: 'multiselect', label: labels.multiselect },
    { value: 'radio', label: labels.radio },
  ];
  return (
    <SelectButton
      value={value}
      options={options}
      onChange={(e) => {
        // `SelectButton` allows nullable values on unselect — block that and
        // keep the previous render mode so the preview always has a target.
        if (e.value) onChange(e.value as RenderAs);
      }}
      allowEmpty={false}
      aria-label={ariaLabel}
      className="fe-ed-cp-segmented"
    />
  );
}

function RenderPreview({
  options,
  renderAs,
  defaultLanguage,
  demo,
  onDemoChange,
  selectPlaceholder,
}: {
  options: FormEngineCatalogOption[];
  renderAs: RenderAs;
  defaultLanguage: string;
  demo: PreviewDemoState;
  onDemoChange: (next: PreviewDemoState) => void;
  selectPlaceholder: string;
}) {
  // Map catalog options into PrimeReact's `{label, value}` shape. The label is
  // already resolved against the project's default language, so the dropdown /
  // multiselect panels render the same text as the option list.
  const items = useMemo(
    () =>
      options.map((o) => ({
        label: renderOptionLabel(o, defaultLanguage),
        value: o.value,
      })),
    [options, defaultLanguage],
  );

  if (renderAs === 'select') {
    return (
      <Dropdown
        value={demo.select ?? null}
        options={items}
        onChange={(e) => onDemoChange({ ...demo, select: e.value ?? undefined })}
        placeholder={selectPlaceholder}
        className="fe-ed-cp-preview-dropdown w-full"
        panelClassName="fe-scope"
        showClear
      />
    );
  }
  if (renderAs === 'multiselect') {
    return (
      <MultiSelect
        value={demo.multi ?? []}
        options={items}
        onChange={(e) => onDemoChange({ ...demo, multi: e.value })}
        placeholder={selectPlaceholder}
        display="chip"
        className="fe-ed-cp-preview-multiselect w-full"
        panelClassName="fe-scope"
      />
    );
  }
  // radio — real RadioButton group, every label clickable.
  return (
    <ul className="fe-ed-cp-preview-radio">
      {items.map((it, idx) => {
        const inputId = `fe-cp-preview-radio-${idx}`;
        const checked = demo.radio === it.value;
        return (
          <li key={`${it.value}-${idx}`}>
            <RadioButton
              inputId={inputId}
              name="fe-cp-preview-radio"
              value={it.value}
              checked={checked}
              onChange={(e) => onDemoChange({ ...demo, radio: e.value })}
            />
            <label htmlFor={inputId} style={{ cursor: 'pointer' }}>
              {it.label}
            </label>
          </li>
        );
      })}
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
  const [showAll, setShowAll] = useState(false);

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
          onPick({ code: projectCatalogCode(cat), name: cat.name });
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
        <OptionsDisclosure
          options={parsed}
          defaultLanguage={defaultLanguage}
          open={showAll}
          onToggle={() => setShowAll((v) => !v)}
        />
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

/** Stable catalog code we write to `field.catalogCode` for project catalogs. */
function projectCatalogCode(c: FormEngineCatalog): string {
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

/** Map system `catalog_item` rows to the preview-friendly option shape. */
function systemItemsToOptions(
  items: SystemCatalogItemRow[],
): FormEngineCatalogOption[] {
  return items
    .filter((it) => !it.softDelete)
    .map((it) => {
      const labelMap = it.labelTranslations;
      const label: FormEngineCatalogOption['label'] =
        labelMap && typeof labelMap === 'object' && Object.keys(labelMap).length
          ? (labelMap as Record<string, string>)
          : it.label ?? it.code;
      return { value: it.code, label };
    });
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
