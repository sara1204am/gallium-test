'use client';

// Form Engine — Editor screen (spec §6). The flagship visual schema editor.
//
// uid → form resolution (NO by-uid endpoint): scan `useWorkbenchForms()` for a
// row whose `uid === formUid` (fallback `id`), then load the full form via
// `useWorkbenchForm`. State + persistence live in `useFormSchema` (in-memory
// `EditorElement[]` mirror + debounced full-schema autosave). Undo / redo /
// restore are server-authoritative: after the mutation the fresh form re-seeds
// the working copy (`applyServerSchema`). Expression validity is computed
// centrally against the live key set to drive the per-field red issue badge.
//
// Layout: a top toolbar over a 3-pane `ResizableSplitter` (Structure | Fields/
// Columns | Field detail), plus the Preview + History drawers and the AI
// dialogs (Generate / Suggest — UI only; AI wiring is Phase 8).
//
// Responsive: the 3-pane splitter is desktop-only. At ≤1024px the layout
// collapses to two panes (Structure left, Center right) and the Field-detail
// pane becomes a right-side `<Sidebar>` drawer auto-opened on field selection.
// At ≤640px Structure also collapses into a left `<Sidebar>` reached from a
// "Show structure" button — the Center is the visible default.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Toast } from 'primereact/toast';
import { Sidebar } from 'primereact/sidebar';
import { Button } from 'primereact/button';
import {
  isLeafField,
  type FieldElement,
  type LeafField,
} from '@ga10/shared';
import { ResizableSplitter } from '../ui/ResizableSplitter';
import { extractRefs } from '../ui/ExpressionInput';
import {
  useMediaQuery,
  FE_BREAKPOINT_MOBILE,
  FE_BREAKPOINT_TABLET,
} from '../hooks/useMediaQuery';
import type { PreviewCatalogs } from '@/components/forms';
import {
  useEditorCatalogs,
  useEditorForm,
  useFormVersions,
  useRedoFormEdit,
  useRestoreFormVersion,
  useSnapshotForm,
  useUndoFormEdit,
  useUndoStatus,
} from './editor-data';
import {
  useAiGenerateSchema,
  useAiSuggestFields,
  useFormEngineAiEnabled,
} from '../hooks/useFormEngine';
import { aiErrorMessage } from './ai-errors';
import { useFormSchema } from './useFormSchema';
import { collectKeys } from './field-element';
import {
  EditorToolbar,
  THEME_ACCENTS,
  THEME_BACKGROUNDS,
  type ThemeBackground,
} from './EditorToolbar';
import { StructureTree } from './StructureTree';
import { CenterPanel, type CenterTab } from './CenterPanel';
import { FieldDetailPanel } from './field-detail/FieldDetailPanel';
import type { CatalogChoice } from './field-detail/BasicsTab';
import { PreviewDrawer } from './PreviewDrawer';
import { HistoryDrawer } from './HistoryDrawer';
import { ProfilesTab } from './ProfilesTab';
import {
  GenerateFromPromptDialog,
  SuggestFieldsDialog,
} from './AiDialogs';
import { CatalogPicker } from './CatalogPicker';
import './editor.css';

const WORKBENCH_HREF = '/admin/form-engine/workbench';

export interface FormEngineEditorProps {
  /** The 8-hex stable `uid` (or id) from the route param. */
  formUid: string;
}

export function FormEngineEditor({ formUid }: FormEngineEditorProps) {
  const t = useTranslations('formEngine.editor');
  const toastRef = useRef<Toast>(null);

  const { formId, form, isLoading, notFound, languages, defaultLanguage } =
    useEditorForm(formUid);

  const onSaveError = useCallback(() => {
    toastRef.current?.show({
      severity: 'error',
      detail: t('autosaveError'),
      life: 4000,
    });
  }, [t]);

  const schema = useFormSchema(formId, { onSaveError });
  const {
    elements,
    columns,
    saveState,
    ready,
    readOnly,
    setReadOnly,
    addFieldType,
    addSection,
    appendElements,
    updateElement,
    duplicateElement,
    removeElement,
    moveElement,
    reorder,
    addColumn,
    removeColumn,
    applyServerSchema,
    flush,
  } = schema;

  // ── AI (Phase 8a) ────────────────────────────────────────────────────────────
  const tAi = useTranslations('formEngine.editor.ai');
  const aiEnabled = useFormEngineAiEnabled();
  const generateMut = useAiGenerateSchema();
  const suggestMut = useAiSuggestFields();
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [suggestError, setSuggestError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<
    Array<{ key: string; label: string; type: string; confidence: number }>
  >([]);

  // ── Catalogs for choice binding + preview resolution ────────────────────────
  const catalogsQuery = useEditorCatalogs(form?.componentId ?? null);
  const catalogList = catalogsQuery.data ?? [];

  // catalogCode → display name (rows by `uid` ?? `id` — the publish `code`).
  const catalogChoices: CatalogChoice[] = useMemo(
    () =>
      catalogList.map((c) => ({ code: c.uid ?? c.id, name: c.name })),
    [catalogList],
  );
  const catalogNames: Record<string, string> = useMemo(() => {
    const m: Record<string, string> = {};
    for (const c of catalogList) m[c.uid ?? c.id] = c.name;
    return m;
  }, [catalogList]);

  // Renderer-shaped catalogs for the live Preview (catalogCode → options).
  const previewCatalogs: PreviewCatalogs = useMemo(() => {
    const out: PreviewCatalogs = {};
    for (const c of catalogList) {
      out[c.uid ?? c.id] = c.options.map((o) => ({
        value: o.value,
        label:
          typeof o.label === 'string'
            ? o.label
            : o.label[defaultLanguage] ?? Object.values(o.label)[0] ?? o.value,
      }));
    }
    return out;
  }, [catalogList, defaultLanguage]);

  // ── Selection (synced across the three panes) ───────────────────────────────
  const [selectedCid, setSelectedCid] = useState<string | null>(null);
  const [centerTab, setCenterTab] = useState<CenterTab>('fields');

  // ── Responsive layout ───────────────────────────────────────────────────────
  // ≤1024px: drop the 3-pane splitter — the Structure becomes a slide-in panel
  // on mobile (a "Show structure" toggle reveals it) and the Field-Detail
  // becomes a right-side drawer opened on field selection.
  const isTablet = useMediaQuery(FE_BREAKPOINT_TABLET);
  const isMobile = useMediaQuery(FE_BREAKPOINT_MOBILE);
  const [structureDrawerOpen, setStructureDrawerOpen] = useState(false);
  const [detailDrawerOpen, setDetailDrawerOpen] = useState(false);

  // Auto-open the field-detail drawer whenever a field is selected on narrow
  // viewports; clearing the selection (or resizing to desktop) closes it.
  useEffect(() => {
    if (!isTablet) {
      setDetailDrawerOpen(false);
      return;
    }
    if (selectedCid) setDetailDrawerOpen(true);
  }, [isTablet, selectedCid]);

  // ── Editor theme (scoped to `.fe-scope`, persisted in localStorage) ─────────
  const editorScopeRef = useRef<HTMLDivElement>(null);
  const [themeAccentId, setThemeAccentId] = useState<string>(
    THEME_ACCENTS[0]?.id ?? 'indigo',
  );
  const [themeBackground, setThemeBackground] = useState<ThemeBackground>(
    THEME_BACKGROUNDS[0]?.id ?? 'warm',
  );

  // Restore persisted theme once on mount.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const a = window.localStorage.getItem('fe.theme.accent');
    const b = window.localStorage.getItem('fe.theme.bg') as ThemeBackground | null;
    if (a && THEME_ACCENTS.some((x) => x.id === a)) setThemeAccentId(a);
    if (b && THEME_BACKGROUNDS.some((x) => x.id === b)) setThemeBackground(b);
  }, []);

  // Apply CSS variables to the editor scope whenever theme changes.
  useEffect(() => {
    const scope = editorScopeRef.current;
    if (!scope) return;
    const accent = THEME_ACCENTS.find((a) => a.id === themeAccentId);
    const bg = THEME_BACKGROUNDS.find((b) => b.id === themeBackground);
    if (accent) scope.style.setProperty('--fe-accent', accent.color);
    if (bg) scope.style.setProperty('--fe-bg', bg.bg);
  }, [themeAccentId, themeBackground]);

  const handleThemeAccent = useCallback((id: string) => {
    setThemeAccentId(id);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('fe.theme.accent', id);
    }
  }, []);
  const handleThemeBackground = useCallback((id: ThemeBackground) => {
    setThemeBackground(id);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('fe.theme.bg', id);
    }
  }, []);

  // ── Drawers / dialogs ───────────────────────────────────────────────────────
  const [previewOpen, setPreviewOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [profilesOpen, setProfilesOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  /** The cid of the field whose Basics tab opened the catalog picker. */
  const [catalogPickerCid, setCatalogPickerCid] = useState<string | null>(null);

  // Per-field validity reported by the detail panel (constraint/relevant/calc).
  const [exprValidity, setExprValidity] = useState<Record<string, boolean>>({});

  // ── Seed the working copy on first load + reset selection per form ──────────
  useEffect(() => {
    if (form) {
      applyServerSchema(form.schema, form.columns);
      setReadOnly(false);
      setSelectedCid(null);
      setExprValidity({});
    }
    // Re-seed only when the loaded form identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formId, form?.updatedAt]);

  // ── Expression issue set (live-validate against the key set) ─────────────────
  const knownKeys = useMemo(() => Array.from(collectKeys(elements)), [elements]);

  const setFieldExprValidity = useCallback((cid: string, valid: boolean) => {
    setExprValidity((prev) =>
      prev[cid] === valid ? prev : { ...prev, [cid]: valid },
    );
  }, []);

  // Authoritative issue set: a field has an issue when ANY of its expressions
  // references an unknown key, OR the detail panel reported it invalid.
  const issueCids = useMemo(() => {
    const known = new Set(knownKeys);
    const bad = new Set<string>();
    for (const row of elements) {
      if (!isLeafField(row.element)) continue;
      const f = row.element;
      const exprs = [
        f.validators?.constraint,
        f.validators?.relevant,
        f.calculation,
      ].filter((e): e is string => typeof e === 'string' && e.length > 0);
      const hasUnknownRef = exprs.some((expr) =>
        extractRefs(expr).some((ref) => !known.has(ref)),
      );
      if (hasUnknownRef || exprValidity[row.cid] === false) bad.add(row.cid);
    }
    return bad;
  }, [elements, knownKeys, exprValidity]);

  // ── Undo / redo / versions ───────────────────────────────────────────────────
  const undoStatus = useUndoStatus(formId);
  const undoEdit = useUndoFormEdit();
  const redoEdit = useRedoFormEdit();
  const snapshot = useSnapshotForm();
  const restore = useRestoreFormVersion();
  const versionsQuery = useFormVersions(historyOpen ? formId : null);
  const [restoringVersion, setRestoringVersion] = useState<number | null>(null);

  const handleUndo = useCallback(() => {
    if (!formId) return;
    undoEdit.mutate(formId, {
      onSuccess: (res) => {
        if (res.ok && res.undone && res.entry?.afterState) {
          // The fresh form arrives via query invalidation → re-seed effect.
        } else if (!res.undone) {
          toastRef.current?.show({
            severity: 'info',
            detail: t('undoError'),
            life: 2500,
          });
        }
      },
    });
  }, [formId, undoEdit, t]);

  const handleRedo = useCallback(() => {
    if (!formId) return;
    redoEdit.mutate(formId, {
      onSuccess: (res) => {
        if (!res.redone) {
          toastRef.current?.show({
            severity: 'info',
            detail: t('redoError'),
            life: 2500,
          });
        }
      },
    });
  }, [formId, redoEdit, t]);

  const handleSaveVersion = useCallback(() => {
    if (!formId) return;
    flush(); // persist any pending autosave before snapshotting
    snapshot.mutate(
      { formId, input: {} },
      {
        onSuccess: (res) =>
          toastRef.current?.show({
            severity: 'success',
            detail: t('versionSaved', { version: res.version }),
            life: 3000,
          }),
        onError: () =>
          toastRef.current?.show({
            severity: 'error',
            detail: t('versionSaveError'),
            life: 4000,
          }),
      },
    );
  }, [formId, flush, snapshot, t]);

  const handleRestore = useCallback(
    (version: number) => {
      if (!formId) return;
      setRestoringVersion(version);
      restore.mutate(
        { formId, version },
        {
          onSuccess: (res) => {
            setHistoryOpen(false);
            setReadOnly(false);
            toastRef.current?.show({
              severity: 'success',
              detail: t('restoreSuccess', { version: res.version }),
              life: 3000,
            });
            // The invalidated workbench-form query refetches → re-seed effect.
          },
          onError: () =>
            toastRef.current?.show({
              severity: 'error',
              detail: t('restoreError'),
              life: 4000,
            }),
          onSettled: () => setRestoringVersion(null),
        },
      );
    },
    [formId, restore, setReadOnly, t],
  );

  // ── Selected element ─────────────────────────────────────────────────────────
  const selection = useMemo(() => {
    if (!selectedCid) return null;
    const row = elements.find((e) => e.cid === selectedCid);
    return row ? { cid: row.cid, element: row.element } : null;
  }, [elements, selectedCid]);

  // ── Add field / section, then select the new element ─────────────────────────
  const handleAddType = useCallback(
    (type: Parameters<typeof addFieldType>[0]) => {
      const cid = addFieldType(type);
      if (cid) {
        setSelectedCid(cid);
        setCenterTab('fields');
      }
    },
    [addFieldType],
  );
  const handleAddSection = useCallback(() => {
    const cid = addSection();
    if (cid) setSelectedCid(cid);
  }, [addSection]);

  const handleRemove = useCallback(
    (cid: string) => {
      removeElement(cid);
      setSelectedCid((cur) => (cur === cid ? null : cur));
    },
    [removeElement],
  );

  // ── AI: generate from prompt / suggest fields ────────────────────────────────
  const fieldRefs = useMemo(
    () =>
      elements
        .filter((row) => isLeafField(row.element))
        .map((row) => {
          const f = row.element as LeafField;
          return { key: f.key, label: f.label || f.key, type: f.type };
        }),
    [elements],
  );

  const handleGenerate = useCallback(
    (description: string) => {
      setGenerateError(null);
      generateMut.mutate(
        { description, languages },
        {
          onSuccess: (res) => {
            const cid = appendElements(res.fields);
            if (cid) {
              setSelectedCid(cid);
              setCenterTab('fields');
            }
            setGenerateOpen(false);
            toastRef.current?.show({
              severity: 'success',
              detail: tAi('generateApplied', { count: res.fields.length }),
              life: 3000,
            });
          },
          onError: (e) => setGenerateError(aiErrorMessage(e, tAi)),
        },
      );
    },
    [appendElements, generateMut, languages, tAi],
  );

  const handleOpenSuggest = useCallback(() => {
    setSuggestError(null);
    setSuggestions([]);
    setSuggestOpen(true);
    suggestMut.mutate(
      { formFields: fieldRefs, title: form?.title, languages },
      {
        onSuccess: (res) =>
          setSuggestions(
            res.suggestedCommonFields.map((s) => ({
              key: s.key,
              label: s.label,
              type: s.type,
              confidence: s.confidence,
            })),
          ),
        onError: (e) => setSuggestError(aiErrorMessage(e, tAi)),
      },
    );
  }, [fieldRefs, form?.title, languages, suggestMut, tAi]);

  const handleAddSuggestion = useCallback(
    (s: { key: string; label: string; type: string }) => {
      const cid = appendElements([
        { type: s.type as LeafField['type'], key: s.key, label: s.label },
      ]);
      if (cid) {
        setSelectedCid(cid);
        setCenterTab('fields');
      }
      // Remove the added suggestion from the list (it's now in the form).
      setSuggestions((prev) => prev.filter((x) => x.key !== s.key));
    },
    [appendElements],
  );

  // ── Locked keys (best-effort): approved forms guard their existing keys. ─────
  const lockedKeys = useMemo<ReadonlySet<string>>(() => {
    if (!form || (form.status !== 'approved' && !form.reviewerApproved)) {
      return new Set<string>();
    }
    const keys = new Set<string>();
    for (const el of form.schema) {
      if (isLeafField(el) && el.key) keys.add(el.key);
    }
    return keys;
  }, [form]);

  // ── Responsive layout renderers ─────────────────────────────────────────────
  // Three reusable pane bodies — composed differently per breakpoint:
  //   • Desktop (>1024px): horizontal 3-pane resizable splitter.
  //   • Tablet (641–1024px): Structure + Center side-by-side; field-detail in
  //     a right-side `<Sidebar>` drawer opened on field selection.
  //   • Mobile (≤640px): single column with the Center as default; Structure
  //     opens from a "Show structure" button into a left `<Sidebar>`; field-
  //     detail still opens in the right `<Sidebar>` on selection.
  // The Structure / Center / Field-detail subtrees are factored into local
  // values so each branch can place them without code duplication.

  const structurePane = (
    <StructureTree
      elements={elements}
      selectedCid={selectedCid}
      issueCids={issueCids}
      onSelect={(cid) => {
        setSelectedCid(cid);
        // On mobile selecting from the Structure drawer should close it so the
        // user lands on the Center view (and the detail drawer opens via the
        // effect). Tablet keeps Structure visible alongside Center.
        if (isMobile) setStructureDrawerOpen(false);
      }}
    />
  );

  const centerPane = (
    <CenterPanel
      tab={centerTab}
      onTabChange={setCenterTab}
      elements={elements}
      columns={columns}
      schema={form?.schema ?? []}
      selectedCid={selectedCid}
      issueCids={issueCids}
      catalogNames={catalogNames}
      readOnly={readOnly}
      onSelect={setSelectedCid}
      onAddType={handleAddType}
      onAddSection={handleAddSection}
      onDuplicate={duplicateElement}
      onRemove={handleRemove}
      onMove={moveElement}
      onReorder={reorder}
      onAddColumn={addColumn}
      onRemoveColumn={removeColumn}
    />
  );

  const showAiDisabledToast = useCallback(() => {
    toastRef.current?.show({
      severity: 'warn',
      detail: t('aiDisabledToast'),
      life: 3500,
    });
  }, [t]);

  const detailPane = (
    <FieldDetailPanel
      selection={selection}
      languages={languages}
      defaultLang={defaultLanguage}
      columns={columns}
      catalogs={catalogChoices}
      knownKeys={knownKeys}
      allFields={fieldRefs}
      lockedKeys={lockedKeys}
      readOnly={readOnly}
      onChange={updateElement}
      onExprValidity={setFieldExprValidity}
      onOpenCatalogPicker={(cid) => setCatalogPickerCid(cid)}
      onAiDisabledHint={showAiDisabledToast}
    />
  );

  function renderLayout() {
    if (!isTablet) {
      // ── Desktop: 3-pane horizontal splitter (unchanged from prior versions).
      return (
        <ResizableSplitter
          storageKey="editor-3pane"
          defaultSizes={[24, 44, 32]}
        >
          <ResizableSplitter.Panel minSize={16}>
            {structurePane}
          </ResizableSplitter.Panel>
          <ResizableSplitter.Panel minSize={28}>
            {centerPane}
          </ResizableSplitter.Panel>
          <ResizableSplitter.Panel minSize={20}>
            {detailPane}
          </ResizableSplitter.Panel>
        </ResizableSplitter>
      );
    }
    if (isMobile) {
      // ── Mobile: single column, Center is the default. Structure opens from
      // a "Show structure" button at the top; Field-detail opens on selection.
      return (
        <div className="fe-ed-mobile">
          <div className="fe-ed-mobile-bar">
            <Button
              icon="pi pi-sitemap"
              label={t('showStructure')}
              text
              onClick={() => setStructureDrawerOpen(true)}
              className="fe-ed-mobile-bar-btn"
            />
          </div>
          <div className="fe-ed-mobile-center">{centerPane}</div>
        </div>
      );
    }
    // ── Tablet: Structure (narrower left) + Center side-by-side. Field-detail
    // is the right Sidebar drawer (rendered alongside the dialogs further down).
    return (
      <div className="fe-ed-tablet">
        <div className="fe-ed-tablet-structure">{structurePane}</div>
        <div className="fe-ed-tablet-center">{centerPane}</div>
      </div>
    );
  }

  // ── Render: states ───────────────────────────────────────────────────────────
  const backLink = (
    <Link href={WORKBENCH_HREF} className="fe-ed-back">
      <i className="pi pi-arrow-left" aria-hidden />
      {t('backToWorkbench')}
    </Link>
  );

  if (isLoading || (formId && !ready && !notFound)) {
    return (
      <div>
        {backLink}
        <div className="fe-ed-state" role="status">
          <i className="pi pi-spinner pi-spin" aria-hidden />
          {t('loading')}
        </div>
      </div>
    );
  }

  if (notFound || !form || !formId) {
    return (
      <div>
        {backLink}
        <div className="fe-ed-state" role="alert">
          <i className="pi pi-exclamation-triangle" aria-hidden />
          {t('notFound')}
        </div>
      </div>
    );
  }

  return (
    <div>
      <Toast ref={toastRef} position="top-right" />
      {backLink}

      <Sidebar
        visible={profilesOpen}
        onHide={() => setProfilesOpen(false)}
        position="right"
        className="fe-ed-drawer fe-ed-profiles-drawer"
        style={{ width: 'min(720px, 100vw)' }}
        showCloseIcon
        header={null}
        modal={false}
        dismissable={false}
        appendTo="self"
      >
        <div className="fe-scope fe-ed-profiles">
          {profilesOpen && formId && (
            <ProfilesTab
              formDefinitionId={formId}
              formFields={fieldRefs}
            />
          )}
        </div>
      </Sidebar>

      <div className="fe-ed" ref={editorScopeRef}>
        <EditorToolbar
          title={form.title}
          version={form.currentVersion}
          saveState={saveState}
          readOnly={readOnly}
          canUndo={undoStatus.data?.canUndo ?? false}
          canRedo={undoStatus.data?.canRedo ?? false}
          undoBusy={undoEdit.isPending}
          redoBusy={redoEdit.isPending}
          saveBusy={snapshot.isPending}
          previewOpen={previewOpen}
          profilesOpen={profilesOpen}
          aiEnabled={aiEnabled}
          themeAccentId={themeAccentId}
          themeBackground={themeBackground}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onGenerate={() => {
            if (!aiEnabled) {
              showAiDisabledToast();
              return;
            }
            setGenerateError(null);
            setGenerateOpen(true);
          }}
          onSuggest={() => {
            if (!aiEnabled) {
              showAiDisabledToast();
              return;
            }
            handleOpenSuggest();
          }}
          onPreview={() => setPreviewOpen((o) => !o)}
          onHistory={() => setHistoryOpen(true)}
          onProfiles={() => setProfilesOpen((o) => !o)}
          onSave={handleSaveVersion}
          onThemeAccent={handleThemeAccent}
          onThemeBackground={handleThemeBackground}
        />

        {readOnly && (
          <div className="fe-ed-readonly-banner" role="status">
            <i className="pi pi-eye" aria-hidden />
            <span>{t('readOnlyBanner', { version: form.currentVersion })}</span>
            <span className="fe-ed-readonly-banner-spacer" />
          </div>
        )}

        <div className="fe-ed-body">
          {renderLayout()}
        </div>
      </div>

      <PreviewDrawer
        visible={previewOpen}
        onHide={() => setPreviewOpen(false)}
        schema={currentSchema(elements)}
        catalogs={previewCatalogs}
      />
      <HistoryDrawer
        visible={historyOpen}
        onHide={() => setHistoryOpen(false)}
        versions={versionsQuery.data ?? []}
        currentVersion={form.currentVersion}
        loading={versionsQuery.isLoading}
        restoringVersion={restoringVersion}
        readOnly={readOnly}
        onRestore={handleRestore}
      />
      <GenerateFromPromptDialog
        visible={generateOpen}
        onHide={() => setGenerateOpen(false)}
        onGenerate={handleGenerate}
        loading={generateMut.isPending}
        error={generateError}
      />
      <SuggestFieldsDialog
        visible={suggestOpen}
        onHide={() => setSuggestOpen(false)}
        suggestions={suggestions}
        onAdd={handleAddSuggestion}
        loading={suggestMut.isPending}
        error={suggestError}
      />

      {(() => {
        const picking = catalogPickerCid
          ? elements.find((e) => e.cid === catalogPickerCid)
          : null;
        const pickingLeaf =
          picking && isLeafField(picking.element) ? picking.element : null;
        const pickingType =
          pickingLeaf && (pickingLeaf.type === 'select' ||
            pickingLeaf.type === 'multiselect' ||
            pickingLeaf.type === 'radio')
            ? pickingLeaf.type
            : 'select';
        return (
          <CatalogPicker
            open={catalogPickerCid != null}
            componentId={form?.componentId ?? null}
            defaultLanguage={defaultLanguage}
            currentCode={pickingLeaf?.catalogCode ?? null}
            fieldType={pickingType}
            onClose={() => setCatalogPickerCid(null)}
            onPick={({ code }) => {
              if (catalogPickerCid && pickingLeaf) {
                updateElement(catalogPickerCid, {
                  ...pickingLeaf,
                  catalogCode: code,
                });
              }
              setCatalogPickerCid(null);
            }}
          />
        );
      })()}

      {/* ── Narrow-viewport drawers ─────────────────────────────────────────
       * Only mounted while the editor is in tablet/mobile mode. PrimeReact's
       * Sidebar portals to <body>, so we wrap the drawer body in a `.fe-scope`
       * container — without it, the `.fe-scope`-prefixed pane styles wouldn't
       * apply inside the portaled DOM subtree. */}
      {isTablet && (
        <>
          {isMobile && (
            <Sidebar
              visible={structureDrawerOpen}
              onHide={() => setStructureDrawerOpen(false)}
              position="left"
              className="fe-ed-side-drawer fe-ed-side-drawer-structure"
              header={t('structure')}
            >
              <div className="fe-scope fe-ed-side-drawer-body">
                {structurePane}
              </div>
            </Sidebar>
          )}
          <Sidebar
            visible={detailDrawerOpen}
            onHide={() => {
              setDetailDrawerOpen(false);
              // Closing the drawer also clears selection so the next tap on a
              // field re-opens it (mirrors the desktop "click again to focus").
              setSelectedCid(null);
            }}
            position="right"
            className="fe-ed-side-drawer fe-ed-side-drawer-detail"
            header={selection ? t('fieldDetail') : t('selectAField')}
          >
            <div className="fe-scope fe-ed-side-drawer-body">
              {detailPane}
            </div>
          </Sidebar>
        </>
      )}
    </div>
  );
}

/** Project the working `EditorElement[]` back to a raw `FieldElement[]`. */
function currentSchema(
  elements: ReadonlyArray<{ element: FieldElement }>,
): FieldElement[] {
  return elements.map((e) => e.element);
}
