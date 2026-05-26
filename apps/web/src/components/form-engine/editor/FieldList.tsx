'use client';

// Form Engine — Editor center Fields list (spec §6.3, "Fields" tab).
//
// Search box + "Add field" menu over a `@dnd-kit/sortable` reorderable list of
// field rows. Drag reorder is disabled while a search filter is active (with an
// informative hint) and while the form is read-only; keyboard reordering is
// supported via dnd-kit's `KeyboardSensor`. Empty / no-match states per spec.

import { useMemo, useState } from 'react';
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
import { isLeafField } from '@ga10/shared';
import { displayLabel, type EditorElement } from './field-element';
import { FieldListRow } from './FieldListRow';
import { AddFieldMenu } from './AddFieldMenu';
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
  onReorder: (fromCid: string, toCid: string) => void;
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
}: FieldListProps) {
  const t = useTranslations('formEngine.editor');
  const [search, setSearch] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const query = search.trim().toLowerCase();
  const searching = query.length > 0;

  const visible = useMemo(() => {
    if (!searching) return elements;
    return elements.filter((e) =>
      displayLabel(e.element).toLowerCase().includes(query),
    );
  }, [elements, query, searching]);

  const reorderDisabled = readOnly || searching;

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    onReorder(String(active.id), String(over.id));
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
            onClick={() => setMenuOpen((o) => !o)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          />
          {menuOpen && (
            <AddFieldMenu
              onPick={onAddType}
              onAddSection={onAddSection}
              onClose={() => setMenuOpen(false)}
            />
          )}
        </div>
      </div>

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
        ) : visible.length === 0 ? (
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
              items={visible.map((e) => e.cid)}
              strategy={verticalListSortingStrategy}
            >
              <ul className="fe-ed-fieldlist">
                {visible.map((row, i) => {
                  const leaf = isLeafField(row.element) ? row.element : null;
                  const catalogName =
                    leaf?.catalogCode != null
                      ? catalogNames[leaf.catalogCode] ?? leaf.catalogCode
                      : null;
                  return (
                    <FieldListRow
                      key={row.cid}
                      row={row}
                      index={i}
                      total={visible.length}
                      selected={selectedCid === row.cid}
                      hasIssue={issueCids.has(row.cid)}
                      catalogName={catalogName}
                      reorderDisabled={reorderDisabled}
                      readOnly={readOnly}
                      onSelect={onSelect}
                      onDuplicate={onDuplicate}
                      onRemove={onRemove}
                      onMove={onMove}
                    />
                  );
                })}
              </ul>
            </SortableContext>
          </DndContext>
        )}
      </div>
    </>
  );
}
