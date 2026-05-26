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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Toast } from 'primereact/toast';
import {
  isLeafField,
  type FieldElement,
  type LeafField,
} from '@ga10/shared';
import { ResizableSplitter } from '../ui/ResizableSplitter';
import { extractRefs } from '../ui/ExpressionInput';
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
import { EditorToolbar } from './EditorToolbar';
import { StructureTree } from './StructureTree';
import { CenterPanel, type CenterTab } from './CenterPanel';
import { FieldDetailPanel } from './field-detail/FieldDetailPanel';
import type { CatalogChoice } from './field-detail/BasicsTab';
import { PreviewDrawer } from './PreviewDrawer';
import { HistoryDrawer } from './HistoryDrawer';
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
    getQa,
    setQa,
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

  // ── Drawers / dialogs ───────────────────────────────────────────────────────
  const [previewOpen, setPreviewOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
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

      <div className="fe-ed">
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
          aiEnabled={aiEnabled}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onGenerate={() => {
            setGenerateError(null);
            setGenerateOpen(true);
          }}
          onSuggest={handleOpenSuggest}
          onPreview={() => setPreviewOpen((o) => !o)}
          onHistory={() => setHistoryOpen(true)}
          onSave={handleSaveVersion}
        />

        {readOnly && (
          <div className="fe-ed-readonly-banner" role="status">
            <i className="pi pi-eye" aria-hidden />
            <span>{t('readOnlyBanner', { version: form.currentVersion })}</span>
            <span className="fe-ed-readonly-banner-spacer" />
          </div>
        )}

        <div className="fe-ed-body">
          <ResizableSplitter
            storageKey="editor-3pane"
            defaultSizes={[24, 44, 32]}
          >
            <ResizableSplitter.Panel minSize={16}>
              <StructureTree
                elements={elements}
                selectedCid={selectedCid}
                issueCids={issueCids}
                onSelect={setSelectedCid}
              />
            </ResizableSplitter.Panel>

            <ResizableSplitter.Panel minSize={28}>
              <CenterPanel
                tab={centerTab}
                onTabChange={setCenterTab}
                elements={elements}
                columns={columns}
                schema={form.schema}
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
            </ResizableSplitter.Panel>

            <ResizableSplitter.Panel minSize={20}>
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
                qa={selectedCid ? getQa(selectedCid) : { must: {}, should: {}, nice: {} }}
                onChange={updateElement}
                onQaChange={setQa}
                onExprValidity={setFieldExprValidity}
                onOpenCatalogPicker={(cid) => setCatalogPickerCid(cid)}
              />
            </ResizableSplitter.Panel>
          </ResizableSplitter>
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
    </div>
  );
}

/** Project the working `EditorElement[]` back to a raw `FieldElement[]`. */
function currentSchema(
  elements: ReadonlyArray<{ element: FieldElement }>,
): FieldElement[] {
  return elements.map((e) => e.element);
}
