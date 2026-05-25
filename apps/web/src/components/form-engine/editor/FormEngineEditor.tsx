'use client';

// Form Engine — visual schema editor (top-level canvas).
//
// FE-5. The full editor surface for one workbench form: a left field list
// with @dnd-kit drag-reorder + structure tree, a centre/right tabbed
// field-detail panel, and a top toolbar (save / undo / redo / version
// history). Supersedes the v3 `FormBuilderEditor.tsx`.
//
// Behavioural spec: casper-zn45/form-engine-ui/lib/fe-form-editor.js.

import { useCallback, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Sidebar } from 'primereact/sidebar';
import { Splitter, SplitterPanel } from 'primereact/splitter';
import { TabPanel, TabView } from 'primereact/tabview';
import { Toast } from 'primereact/toast';
import {
  isLeafField,
  isSectionSentinel,
  type FieldElement,
  type FormEngineCatalog,
  type FormEngineFormVersion,
  type LeafField,
  type SectionSentinel,
  type WorkbenchForm,
} from '@ga10/shared';
import { FieldDetailPanel } from '../field-detail/FieldDetailPanel';
import { emptyQaBlock, syncQaMirror, type QaBlock } from '../field-detail/qa-coverage';
import { validateExpression } from '../field-detail/expression-validator';
import { AddFieldMenu } from './AddFieldMenu';
import { FieldListRow } from './FieldListRow';
import { FormPreview } from './FormPreview';
import { StructureTree } from './StructureTree';
import { TableColumnsPanel } from './TableColumnsPanel';
import { VersionHistory } from './VersionHistory';
import { collectKeys } from './field-element';
import {
  useCatalogs,
  useFormVersions,
  useRedoForm,
  useRestoreVersion,
  useSaveForm,
  useUndoForm,
} from './editor-data';
import { schemaOf, useFormSchema } from './useFormSchema';
import {
  generateSchemaFromPrompt,
  suggestCommonFields,
  type SuggestedCommonField,
} from '@/lib/api/form-engine';

interface FormEngineEditorProps {
  /** The workbench form being authored. */
  form: WorkbenchForm;
}

/**
 * The visual schema editor for one workbench form. Resolves the binding
 * catalogs via TanStack Query, then renders the editor canvas.
 */
export function FormEngineEditor({ form }: FormEngineEditorProps) {
  const catalogsQuery = useCatalogs(form.componentId);
  return <EditorInner form={form} catalogsOverride={catalogsQuery.data ?? []} />;
}

/**
 * Internal editor — split out so a Storybook story / test can inject
 * catalogs without a query provider.
 */
export function EditorInner({
  form,
  catalogsOverride,
}: {
  form: WorkbenchForm;
  catalogsOverride: FormEngineCatalog[] | undefined;
}) {
  const t = useTranslations('formEngine.editor');
  const tAi = useTranslations('formEngine.editor.ai');
  const tPreview = useTranslations('formEngine.editor.preview');
  const schema = useFormSchema(form.fields, form.columns ?? []);
  const {
    elements,
    structure,
    columns,
    dirty,
    canUndo,
    canRedo,
    addField,
    addSection,
    appendElements,
    removeElement,
    duplicateElement,
    updateElement,
    moveElement,
    nudgeElement,
    setColumns,
    unlinkColumnFromFields,
    reset,
    markClean,
  } = schema;

  // Toast for transient notifications surfaced by sub-panels (e.g. the
  // Columns tab announces unlink actions).
  const toastRef = useRef<Toast>(null);
  const notify = useCallback(
    (
      severity: 'success' | 'info' | 'warn' | 'error',
      summary: string,
      detail?: string,
    ) => {
      toastRef.current?.show({ severity, summary, detail, life: 5000 });
    },
    [],
  );

  const [selectedCid, setSelectedCid] = useState<string | null>(
    elements[0]?.cid ?? null,
  );
  const [search, setSearch] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewVersion, setPreviewVersion] = useState<number | null>(null);
  // Editor AI (REQ-7) toolbar: generate-from-prompt + suggest-common-fields.
  const [genOpen, setGenOpen] = useState(false);
  const [genPrompt, setGenPrompt] = useState('');
  const [genBusy, setGenBusy] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestBusy, setSuggestBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<SuggestedCommonField[]>([]);
  // QA blocks keyed by field uid — editor-local authoring metadata.
  // FOLLOW-UP: the `qa` sub-block is not part of the FE-0 `LeafField` wire
  // shape; persisting it (e.g. inside the field JSON via the autosave PUT)
  // is a deferred enhancement of the FORM_QA_RULES integration.
  const [qaByUid, setQaByUid] = useState<Record<string, QaBlock>>({});

  const saveMutation = useSaveForm();
  const undoMutation = useUndoForm();
  const redoMutation = useRedoForm();
  const restoreMutation = useRestoreVersion();
  const versionsQuery = useFormVersions(form.id, historyOpen);

  const catalogs = catalogsOverride ?? [];

  const readOnly = previewVersion !== null;
  const knownFields = useMemo(() => collectKeys(elements), [elements]);
  const loadedKeys = useMemo(
    () =>
      new Set(
        form.fields.filter(isLeafField).map((f) => f.key),
      ),
    [form.fields],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const selected = useMemo(
    () => elements.find((e) => e.cid === selectedCid) ?? null,
    [elements, selectedCid],
  );

  /** Per-field issue flag — drives the red badge in the list. */
  const issueByCid = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const { cid, element } of elements) {
      if (!isLeafField(element)) continue;
      const v = element.validators;
      const bad =
        (v?.constraint &&
          !validateExpression(v.constraint, knownFields, 'constraint').valid) ||
        (v?.relevant &&
          !validateExpression(v.relevant, knownFields, 'relevant').valid) ||
        (element.calculation &&
          !validateExpression(element.calculation, knownFields, 'calculation')
            .valid);
      map.set(cid, !!bad);
    }
    return map;
  }, [elements, knownFields]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return elements;
    return elements.filter(({ element }) => {
      if (isSectionSentinel(element)) return element.text.toLowerCase().includes(q);
      return (
        element.key.toLowerCase().includes(q) ||
        (element.label ?? '').toLowerCase().includes(q) ||
        element.type.toLowerCase().includes(q)
      );
    });
  }, [elements, search]);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (over && active.id !== over.id) {
        moveElement(String(active.id), String(over.id));
      }
    },
    [moveElement],
  );

  const handleAddField = useCallback(
    (type: Parameters<typeof addField>[0]) => {
      const cid = addField(type, selectedCid);
      setSelectedCid(cid);
    },
    [addField, selectedCid],
  );

  const handleAddSection = useCallback(() => {
    const cid = addSection(selectedCid);
    setSelectedCid(cid);
  }, [addSection, selectedCid]);

  const handleRemove = useCallback(
    (cid: string) => {
      removeElement(cid);
      if (selectedCid === cid) setSelectedCid(null);
    },
    [removeElement, selectedCid],
  );

  const handleDuplicate = useCallback(
    (cid: string) => {
      const newCid = duplicateElement(cid);
      if (newCid) setSelectedCid(newCid);
    },
    [duplicateElement],
  );

  const handleFieldChange = useCallback(
    (next: LeafField) => {
      if (!selectedCid) return;
      updateElement(selectedCid, next);
      // Mirror validators into the QA block so the author affirms intent.
      if (next.uid) {
        setQaByUid((prev) => {
          const block = prev[next.uid as string] ?? emptyQaBlock();
          return { ...prev, [next.uid as string]: syncQaMirror(next, block) };
        });
      }
    },
    [selectedCid, updateElement],
  );

  const handleSectionChange = useCallback(
    (next: SectionSentinel) => {
      if (selectedCid) updateElement(selectedCid, next);
    },
    [selectedCid, updateElement],
  );

  const handleQaChange = useCallback(
    (next: QaBlock) => {
      const uid = selected && isLeafField(selected.element)
        ? selected.element.uid
        : undefined;
      if (uid) setQaByUid((prev) => ({ ...prev, [uid]: next }));
    },
    [selected],
  );

  const selectedQa = useMemo<QaBlock>(() => {
    if (selected && isLeafField(selected.element) && selected.element.uid) {
      return qaByUid[selected.element.uid] ?? emptyQaBlock();
    }
    return emptyQaBlock();
  }, [selected, qaByUid]);

  const handleSave = useCallback(() => {
    const fields = schemaOf(schema);
    saveMutation.mutate(
      { formUid: form.uid ?? form.id, fields, columns, notes: '' },
      { onSuccess: () => markClean() },
    );
  }, [schema, columns, saveMutation, form.uid, form.id, markClean]);

  // --- Editor AI toolbar (REQ-7) ---
  const handleGenerateFromPrompt = useCallback(async () => {
    const description = genPrompt.trim();
    if (!description) return;
    setGenBusy(true);
    try {
      const res = await generateSchemaFromPrompt({
        description,
        languages: form.detectedLanguages ?? ['en'],
      });
      appendElements(res.fields as FieldElement[]);
      notify('success', tAi('generateApplied', { count: res.fields.length }));
      setGenOpen(false);
      setGenPrompt('');
    } catch {
      notify('error', tAi('failed'));
    } finally {
      setGenBusy(false);
    }
  }, [genPrompt, form.detectedLanguages, appendElements, notify, tAi]);

  const handleSuggestFields = useCallback(async () => {
    if (!form.componentId) return;
    setSuggestOpen(true);
    setSuggestBusy(true);
    setSuggestions([]);
    try {
      const res = await suggestCommonFields(form.componentId);
      setSuggestions(res.suggestedCommonFields);
    } catch {
      notify('error', tAi('failed'));
      setSuggestOpen(false);
    } finally {
      setSuggestBusy(false);
    }
  }, [form.componentId, notify, tAi]);

  const handleUndo = useCallback(() => {
    undoMutation.mutate(
      { formUid: form.uid ?? form.id },
      {
        onSuccess: (res: { fields: FieldElement[] }) => {
          schema.reset(res.fields);
          setSelectedCid(null);
        },
      },
    );
  }, [undoMutation, form.uid, form.id, schema]);

  const handleRedo = useCallback(() => {
    redoMutation.mutate(
      { formUid: form.uid ?? form.id },
      {
        onSuccess: (res: { fields: FieldElement[] }) => {
          schema.reset(res.fields);
          setSelectedCid(null);
        },
      },
    );
  }, [redoMutation, form.uid, form.id, schema]);

  const handlePreview = useCallback(
    (version: FormEngineFormVersion) => {
      reset(version.fields);
      setPreviewVersion(version.version);
      setSelectedCid(null);
    },
    [reset],
  );

  const handleBackToLatest = useCallback(() => {
    reset(form.fields);
    setPreviewVersion(null);
    setSelectedCid(null);
  }, [reset, form.fields]);

  const handleRestore = useCallback(
    (version: FormEngineFormVersion) => {
      restoreMutation.mutate(
        { formUid: form.uid ?? form.id, version },
        {
          onSuccess: () => {
            reset(version.fields);
            setPreviewVersion(null);
          },
        },
      );
    },
    [restoreMutation, form.uid, form.id, reset],
  );

  // Convert editor-element rows back into raw fields for the columns panel,
  // which only consumes the wire shape (and never the cid envelope).
  const fieldsForColumns = useMemo(
    () => elements.map((row) => row.element),
    [elements],
  );

  return (
    <div style={styles.root}>
      <Toast ref={toastRef} />
      <header style={styles.toolbar}>
        <div style={styles.toolbarMain}>
          <h1 style={styles.title}>{form.title}</h1>
          <span style={styles.versionTag}>v{form.currentVersion}</span>
          {dirty && <span style={styles.dirtyTag}>{t('unsaved')}</span>}
          {readOnly && <span style={styles.readOnlyTag}>{t('readOnlyPreview')}</span>}
        </div>
        <div style={styles.toolbarActions}>
          <Button
            type="button"
            icon="pi pi-undo"
            label={t('undo')}
            size="small"
            text
            disabled={readOnly || (!canUndo && !undoMutation.isPending)}
            loading={undoMutation.isPending}
            onClick={handleUndo}
          />
          <Button
            type="button"
            icon="pi pi-refresh"
            label={t('redo')}
            size="small"
            text
            disabled={readOnly || (!canRedo && !redoMutation.isPending)}
            loading={redoMutation.isPending}
            onClick={handleRedo}
          />
          <Button
            type="button"
            icon="pi pi-sparkles"
            label={tAi('generateFromPrompt')}
            size="small"
            text
            disabled={readOnly}
            onClick={() => setGenOpen(true)}
          />
          <Button
            type="button"
            icon="pi pi-lightbulb"
            label={tAi('suggestFields')}
            size="small"
            text
            disabled={readOnly || !form.componentId}
            loading={suggestBusy}
            onClick={handleSuggestFields}
          />
          <Button
            type="button"
            icon="pi pi-eye"
            label={tPreview('open')}
            size="small"
            text
            onClick={() => setPreviewOpen(true)}
          />
          <Button
            type="button"
            icon="pi pi-history"
            label={t('history')}
            size="small"
            text
            onClick={() => setHistoryOpen((o) => !o)}
          />
          <Button
            type="button"
            icon="pi pi-save"
            label={t('saveVersion')}
            size="small"
            // Enable when there are unsaved edits OR when no version exists yet
            // (so a freshly-analyzed form can be snapshotted as v1).
            disabled={readOnly || (!dirty && (form.currentVersion ?? 0) > 0)}
            loading={saveMutation.isPending}
            onClick={handleSave}
          />
        </div>
      </header>

      <Splitter
        style={styles.splitter}
        gutterSize={6}
        stateKey="fe-editor-splitter"
        stateStorage="local"
      >
        <SplitterPanel size={24} minSize={14} style={styles.treePanel}>
          <StructureTree
            nodes={structure}
            selectedCid={selectedCid}
            onSelect={setSelectedCid}
          />
        </SplitterPanel>

        <SplitterPanel size={42} minSize={26} style={styles.centerPanel}>
          <section aria-label={t('fieldList')} style={styles.panelFill}>
          <TabView>
            <TabPanel header={t('tabs.fields')}>
              <div style={styles.tabBody}>
                <div style={styles.listHeader}>
                  <span className="p-input-icon-left" style={{ flex: 1 }}>
                    <InputText
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={t('searchFields')}
                      aria-label={t('searchFields')}
                      style={{ width: '100%' }}
                    />
                  </span>
                  <AddFieldMenu
                    onAddField={handleAddField}
                    onAddSection={handleAddSection}
                    disabled={readOnly}
                  />
                </div>

                {filtered.length === 0 ? (
                  <p style={styles.emptyList}>
                    {search ? t('noMatchingFields') : t('emptyForm')}
                  </p>
                ) : (
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={handleDragEnd}
                  >
                    <SortableContext
                      items={filtered.map((e) => e.cid)}
                      strategy={verticalListSortingStrategy}
                    >
                      <ul style={styles.fieldList} data-testid="fe-field-list">
                        {filtered.map((row) => {
                          const idx = elements.findIndex((e) => e.cid === row.cid);
                          return (
                            <FieldListRow
                              key={row.cid}
                              row={row}
                              index={idx}
                              total={elements.length}
                              selected={row.cid === selectedCid}
                              hasIssue={issueByCid.get(row.cid) ?? false}
                              onSelect={setSelectedCid}
                              onDuplicate={handleDuplicate}
                              onRemove={handleRemove}
                              onNudge={nudgeElement}
                              disabled={readOnly || !!search}
                            />
                          );
                        })}
                      </ul>
                    </SortableContext>
                  </DndContext>
                )}
                {search && (
                  <p style={styles.searchHint}>
                    {t('reorderDisabledWhileSearching')}
                  </p>
                )}
              </div>
            </TabPanel>
            <TabPanel header={t('tabs.columns')}>
              <div style={styles.tabBody}>
                <TableColumnsPanel
                  columns={columns}
                  fields={fieldsForColumns}
                  onColumnsChange={setColumns}
                  onUnlinkFields={unlinkColumnFromFields}
                  notify={notify}
                />
              </div>
            </TabPanel>
          </TabView>
          </section>
        </SplitterPanel>

        <SplitterPanel size={34} minSize={20} style={styles.detailPanel}>
          <FieldDetailPanel
            element={selected?.element ?? null}
            languages={form.detectedLanguages ?? ['en']}
            catalogs={catalogs}
            columns={columns}
            knownFields={knownFields}
            qa={selectedQa}
            keyLocked={
              !!selected &&
              isLeafField(selected.element) &&
              loadedKeys.has(selected.element.key)
            }
            disabled={readOnly}
            onChange={handleFieldChange}
            onChangeSection={handleSectionChange}
            onChangeQa={handleQaChange}
          />
        </SplitterPanel>
      </Splitter>

      <Sidebar
        visible={historyOpen}
        position="right"
        onHide={() => setHistoryOpen(false)}
        style={{ width: 'min(92vw, 440px)' }}
        header={t('history')}
      >
        <VersionHistory
          versions={versionsQuery.data}
          loading={versionsQuery.isPending}
          currentVersion={form.currentVersion}
          previewingVersion={previewVersion}
          onPreview={handlePreview}
          onBackToLatest={handleBackToLatest}
          onRestore={handleRestore}
          restoring={restoreMutation.isPending}
        />
      </Sidebar>

      <Sidebar
        visible={previewOpen}
        position="right"
        onHide={() => setPreviewOpen(false)}
        style={{ width: 'min(96vw, 560px)' }}
        header={tPreview('title')}
      >
        <FormPreview
          elements={elements}
          catalogs={catalogs}
          locale={(form.detectedLanguages ?? ['en'])[0] ?? 'en'}
        />
      </Sidebar>

      <Dialog
        header={tAi('generateTitle')}
        visible={genOpen}
        onHide={() => setGenOpen(false)}
        style={{ width: 'min(90vw, 540px)' }}
        modal
      >
        <div style={styles.dialogBody}>
          <InputTextarea
            value={genPrompt}
            onChange={(e) => setGenPrompt(e.target.value)}
            placeholder={tAi('generatePlaceholder')}
            rows={5}
            autoResize
            disabled={genBusy}
            aria-label={tAi('generateTitle')}
          />
          <div style={styles.dialogActions}>
            <Button
              type="button"
              label={tAi('cancel')}
              size="small"
              text
              disabled={genBusy}
              onClick={() => setGenOpen(false)}
            />
            <Button
              type="button"
              icon="pi pi-sparkles"
              label={genBusy ? tAi('generating') : tAi('generate')}
              size="small"
              disabled={genBusy || !genPrompt.trim()}
              loading={genBusy}
              onClick={handleGenerateFromPrompt}
            />
          </div>
        </div>
      </Dialog>

      <Dialog
        header={tAi('suggestTitle')}
        visible={suggestOpen}
        onHide={() => setSuggestOpen(false)}
        style={{ width: 'min(90vw, 560px)' }}
        modal
      >
        <div style={styles.dialogBody}>
          <p style={styles.dialogHint}>{tAi('suggestSubtitle')}</p>
          {suggestBusy ? (
            <p>{tAi('working')}</p>
          ) : suggestions.length === 0 ? (
            <p>{tAi('suggestEmpty')}</p>
          ) : (
            <ul style={styles.suggestList}>
              {suggestions.map((s) => (
                <li key={s.key} style={styles.suggestItem}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>{s.label}</strong>{' '}
                    <code style={styles.suggestCode}>{s.key}</code>
                    <span style={styles.suggestMeta}>
                      {s.type} · {Math.round(s.confidence * 100)}%
                    </span>
                  </div>
                  <Button
                    type="button"
                    icon="pi pi-plus"
                    size="small"
                    text
                    aria-label={t('addField')}
                    onClick={() =>
                      appendElements([
                        { type: s.type, key: s.key, label: s.label } as unknown as FieldElement,
                      ])
                    }
                  />
                </li>
              ))}
            </ul>
          )}
          <div style={styles.dialogActions}>
            <Button
              type="button"
              label={tAi('close')}
              size="small"
              text
              onClick={() => setSuggestOpen(false)}
            />
          </div>
        </div>
      </Dialog>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  dialogBody: { display: 'flex', flexDirection: 'column', gap: 12 },
  dialogActions: { display: 'flex', justifyContent: 'flex-end', gap: 8 },
  dialogHint: { margin: 0, fontSize: 12, color: 'var(--color-muted)' },
  suggestList: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 360, overflow: 'auto' },
  suggestItem: { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', border: '1px solid var(--color-border)', borderRadius: 6 },
  suggestCode: { fontSize: 11, color: 'var(--color-muted)' },
  suggestMeta: { display: 'block', fontSize: 11, color: 'var(--color-muted)' },
  root: { display: 'flex', flexDirection: 'column', gap: 16 },
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    flexWrap: 'wrap',
    paddingBottom: 12,
    borderBottom: '1px solid var(--color-border)',
  },
  toolbarMain: { display: 'flex', alignItems: 'baseline', gap: 10 },
  title: { margin: 0, fontSize: 18, fontWeight: 600 },
  versionTag: { fontSize: 12, color: 'var(--color-muted)' },
  dirtyTag: {
    fontSize: 11,
    fontWeight: 500,
    color: 'var(--color-warn, #b45309)',
  },
  readOnlyTag: {
    fontSize: 11,
    fontWeight: 500,
    color: 'var(--color-muted)',
  },
  toolbarActions: { display: 'flex', gap: 4, alignItems: 'center' },
  // REQ-18: three-pane editor — Tree (left) | Canvas/list (centre) | Detail
  // (right) — via PrimeReact Splitter with persisted sizes.
  splitter: {
    height: 'calc(100vh - 260px)',
    minHeight: 420,
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius, 8px)',
  },
  treePanel: { overflow: 'auto', padding: 8, minWidth: 0 },
  centerPanel: { overflow: 'auto', minWidth: 0 },
  detailPanel: { overflow: 'auto', minWidth: 0 },
  panelFill: { display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, height: '100%' },
  tabBody: { display: 'flex', flexDirection: 'column', gap: 10, padding: '4px 2px' },
  listHeader: { display: 'flex', gap: 8, alignItems: 'center' },
  fieldList: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  },
  emptyList: {
    fontSize: 13,
    color: 'var(--color-muted)',
    padding: '16px 8px',
    textAlign: 'center',
  },
  searchHint: { fontSize: 11, color: 'var(--color-muted)', margin: 0 },
  detailColumn: { minWidth: 0 },
  historyColumn: { gridColumn: '1 / -1' },
};
