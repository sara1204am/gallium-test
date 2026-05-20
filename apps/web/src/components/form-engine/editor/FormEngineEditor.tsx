'use client';

// Form Engine — visual schema editor (top-level canvas).
//
// FE-5. The full editor surface for one workbench form: a left field list
// with @dnd-kit drag-reorder + structure tree, a centre/right tabbed
// field-detail panel, and a top toolbar (save / undo / redo / version
// history). Supersedes the v3 `FormBuilderEditor.tsx`.
//
// Behavioural spec: casper-zn45/form-engine-ui/lib/fe-form-editor.js.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { InputText } from 'primereact/inputtext';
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

  // Reset selection when the element list changes (undo/redo/restore) and
  // the current selectedCid no longer exists.
  useEffect(() => {
    if (selectedCid && !elements.some((e) => e.cid === selectedCid)) {
      setSelectedCid(elements[0]?.cid ?? null);
    }
  }, [elements, selectedCid]);

  const [search, setSearch] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [previewVersion, setPreviewVersion] = useState<number | null>(null);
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
            disabled={readOnly || !dirty}
            loading={saveMutation.isPending}
            onClick={handleSave}
          />
        </div>
      </header>

      <div style={styles.layout}>
        <section style={styles.listColumn} aria-label={t('fieldList')}>
          <TabView>
            <TabPanel header={t('tabs.fields')}>
              <div style={styles.tabBody}>
                <StructureTree
                  nodes={structure}
                  selectedCid={selectedCid}
                  onSelect={setSelectedCid}
                />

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

        <section style={styles.detailColumn}>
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
        </section>

        {historyOpen && (
          <aside style={styles.historyColumn}>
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
          </aside>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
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
  layout: {
    display: 'grid',
    gridTemplateColumns: 'minmax(280px, 360px) 1fr',
    gap: 16,
    alignItems: 'start',
  },
  listColumn: { display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 },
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
