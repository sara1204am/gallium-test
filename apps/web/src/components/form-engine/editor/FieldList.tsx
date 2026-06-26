'use client';

// Form Engine — Editor center Fields list (spec §6.3, "Fields" tab).
//
// Search box + "Add field" menu over a `@dnd-kit/sortable` reorderable list of
// field rows. Drag reorder is disabled while a search filter is active (with an
// informative hint) and while the form is read-only; keyboard reordering is
// supported via dnd-kit's `KeyboardSensor`. Empty / no-match states per spec.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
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
import { isLeafField, type AuthoringContainer } from '@ga10/shared';
import {
  CONTAINER_TYPE_CATALOG,
  displayLabel,
  type EditorElement,
} from './field-element';
import { flattenForRender, type RenderRow } from './group-tree';
import { FieldListRow } from './FieldListRow';
import { AddFieldModal } from './AddFieldModal';
import type { FormEngineFieldType } from '@ga10/shared';

export interface FieldListProps {
  elements: EditorElement[];
  selectedCid: string | null;
  issueCids: ReadonlySet<string>;
  /** catalogCode → display name, for the per-row catalog tag. */
  catalogNames: Record<string, string>;
  readOnly: boolean;
  onSelect: (cid: string) => void;
  onAddType: (type: FormEngineFieldType) => void;
  onAddSection: () => void;
  onDuplicate: (cid: string) => void;
  onRemove: (cid: string) => void;
  onMove: (cid: string, direction: -1 | 1) => void;
  onReorder: (fromCid: string, toCid: string, intoContainer?: boolean) => void;
  /** Wrap the selected rows into a layout container (R11). */
  onGroup: (cids: ReadonlySet<string>, type: AuthoringContainer['type']) => void;
  /** Flatten a container row back to top-level. */
  onUngroup: (cid: string) => void;
}

export function FieldList({
  elements,
  selectedCid,
  issueCids,
  catalogNames,
  readOnly,
  onSelect,
  onAddType,
  onAddSection,
  onDuplicate,
  onRemove,
  onMove,
  onReorder,
  onGroup,
  onUngroup,
}: FieldListProps) {
  const t = useTranslations('formEngine.editor');
  const [search, setSearch] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  // Bulk multi-select: cids checked for bulk delete / duplicate.
  const [bulkSelected, setBulkSelected] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  // Drop any selected cid that no longer exists (after delete / reorder / undo).
  useEffect(() => {
    setBulkSelected((prev) => {
      if (prev.size === 0) return prev;
      const live = new Set(elements.map((e) => e.cid));
      const next = new Set<string>();
      for (const cid of prev) if (live.has(cid)) next.add(cid);
      return next.size === prev.size ? prev : next;
    });
  }, [elements]);

  const toggleBulk = useCallback((cid: string) => {
    setBulkSelected((prev) => {
      const next = new Set(prev);
      if (next.has(cid)) next.delete(cid);
      else next.add(cid);
      return next;
    });
  }, []);

  const clearBulk = useCallback(() => setBulkSelected(new Set()), []);

  const handleBulkDuplicate = useCallback(() => {
    for (const cid of bulkSelected) onDuplicate(cid);
    clearBulk();
  }, [bulkSelected, clearBulk, onDuplicate]);

  const handleBulkDelete = useCallback(() => {
    for (const cid of bulkSelected) onRemove(cid);
    clearBulk();
  }, [bulkSelected, clearBulk, onRemove]);

  const handleBulkGroup = useCallback(
    (type: AuthoringContainer['type']) => {
      onGroup(bulkSelected, type);
      clearBulk();
    },
    [bulkSelected, clearBulk, onGroup],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const query = search.trim().toLowerCase();
  const searching = query.length > 0;

  // Flattened render rows (containers followed by their nested children).
  const rows = useMemo(() => flattenForRender(elements), [elements]);
  const topRows = useMemo(() => rows.filter((r) => r.depth === 0), [rows]);
  const childrenByParent = useMemo(() => {
    const map = new Map<string, RenderRow[]>();
    for (const r of rows) {
      if (r.depth > 0 && r.parentId) {
        const arr = map.get(r.parentId) ?? [];
        arr.push(r);
        map.set(r.parentId, arr);
      }
    }
    return map;
  }, [rows]);

  const matched = useMemo(() => {
    if (!searching) return rows;
    return rows.filter((r) => displayLabel(r.element).toLowerCase().includes(query));
  }, [rows, query, searching]);

  const sortableIds = useMemo(
    () => (searching ? matched : rows).map((r) => r.id),
    [searching, matched, rows],
  );

  const reorderDisabled = readOnly || searching;

  // Drag onto a container HEADER (and the dragged row isn't itself a container)
  // drops the field INTO that group; otherwise it's a normal reorder/move.
  const containerHeaderIds = useMemo(
    () => new Set(rows.filter((r) => r.depth === 0 && r.isContainer).map((r) => r.id)),
    [rows],
  );
  const isContainerById = useMemo(
    () => new Map(rows.map((r) => [r.id, r.isContainer] as const)),
    [rows],
  );

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    const intoContainer =
      containerHeaderIds.has(overId) && !isContainerById.get(activeId);
    onReorder(activeId, overId, intoContainer);
  }

  function renderRow(r: RenderRow) {
    const leaf = isLeafField(r.element) ? r.element : null;
    const catalogName =
      leaf?.catalogCode != null
        ? catalogNames[leaf.catalogCode] ?? leaf.catalogCode
        : null;
    return (
      <FieldListRow
        key={r.id}
        row={{ cid: r.id, element: r.element }}
        index={r.index}
        total={r.siblingCount}
        depth={r.depth}
        selected={selectedCid === r.id}
        hasIssue={issueCids.has(r.id)}
        catalogName={catalogName}
        reorderDisabled={reorderDisabled}
        readOnly={readOnly}
        bulkSelectable={!readOnly && r.depth === 0}
        bulkSelected={bulkSelected.has(r.id)}
        onToggleBulk={toggleBulk}
        onSelect={onSelect}
        onDuplicate={onDuplicate}
        onRemove={onRemove}
        onMove={onMove}
        onUngroup={onUngroup}
      />
    );
  }

  return (
    <>
      <div className="fe-ed-fields-toolbar">
        <div className="fe-ed-search">
          <i className="pi pi-search fe-ed-search-icon" aria-hidden />
          <InputText
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchFields')}
            aria-label={t('searchFields')}
          />
        </div>
        <div className="fe-ed-add">
          <Button
            type="button"
            icon="pi pi-plus"
            label={t('addField')}
            size="small"
            disabled={readOnly}
            onClick={() => setMenuOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
          />
        </div>
      </div>

      <AddFieldModal
        visible={menuOpen}
        onHide={() => setMenuOpen(false)}
        onPick={onAddType}
        onAddSection={onAddSection}
      />

      {!readOnly && bulkSelected.size > 0 && (
        <div className="fe-ed-bulkbar" role="toolbar" aria-label={t('fieldList')}>
          <span className="fe-ed-bulkbar-count">
            {t('bulk.selectedCount', { count: bulkSelected.size })}
          </span>
          <span className="fe-ed-bulkbar-actions">
            {CONTAINER_TYPE_CATALOG.map((c) => (
              <Button
                key={c.type}
                type="button"
                icon={c.icon}
                label={t(`container.${c.labelKey}`)}
                tooltip={t('bulk.groupInto', { type: t(`container.${c.labelKey}`) })}
                size="small"
                text
                onClick={() => handleBulkGroup(c.type)}
              />
            ))}
            <Button
              type="button"
              icon="pi pi-copy"
              label={t('bulk.duplicate')}
              size="small"
              text
              onClick={handleBulkDuplicate}
            />
            <Button
              type="button"
              icon="pi pi-trash"
              label={t('bulk.delete')}
              size="small"
              text
              severity="danger"
              onClick={handleBulkDelete}
            />
            <Button
              type="button"
              icon="pi pi-times"
              label={t('bulk.clear')}
              size="small"
              text
              onClick={clearBulk}
            />
          </span>
        </div>
      )}

      <div className="fe-ed-pane-scroll">
        {searching && elements.length > 0 && (
          <p className="fe-ed-reorder-hint">
            <i className="pi pi-info-circle" aria-hidden />
            {t('reorderDisabledWhileSearching')}
          </p>
        )}

        {elements.length === 0 ? (
          <div className="fe-ed-empty">
            <i className="pi pi-list" aria-hidden />
            <span className="fe-ed-empty-text">{t('emptyForm')}</span>
          </div>
        ) : matched.length === 0 ? (
          <div className="fe-ed-empty">
            <i className="pi pi-search" aria-hidden />
            <span className="fe-ed-empty-text">{t('noMatchingFields')}</span>
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={sortableIds}
              strategy={verticalListSortingStrategy}
            >
              {/* biome-ignore lint/a11y/useSemanticElements: a <ul> can't wrap the group blocks (a header row + a nested child list) without invalid <li> nesting — role="list" keeps it accessible */}
              <div className="fe-ed-fieldlist" role="list">
                {searching
                  ? matched.map(renderRow)
                  : topRows.map((top) => {
                      if (!top.isContainer) return renderRow(top);
                      const kids = childrenByParent.get(top.id) ?? [];
                      return (
                        <div key={top.id} className="fe-ed-group">
                          {renderRow(top)}
                          <div className="fe-ed-group-children">
                            {kids.length > 0 ? (
                              kids.map(renderRow)
                            ) : (
                              <p className="fe-ed-group-empty">
                                {t('emptyGroup')}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>
    </>
  );
}
