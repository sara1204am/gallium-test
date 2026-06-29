'use client';

// Form Engine — Editor Structure tree (left pane).
//
// A hierarchical Sections → child-fields tree built from the flat
// `EditorElement[]` via `buildStructureTree`. Clicking any node selects the
// element (which syncs the center list + right detail). Section nodes collapse;
// leaf rows show the required marker + an issue dot when an expression on that
// field is invalid.
//
// Drag-and-drop: every row (section sentinel + leaf) is a `@dnd-kit/sortable`
// item over the flat document-ordered cid list, mirroring the center Fields
// list. Dragging reorders through the SAME `reorder(fromCid, toCid)` mutator —
// because sections are flat sentinels in the same list, dropping a field under a
// different section just reorders it past that sentinel, no extra model work.
// Each row exposes a dedicated grip handle so click-to-select and the section
// collapse toggle keep working. Disabled while `readOnly`.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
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
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { isAuthoringContainer, isLeafField, type FormElement } from '@ga10/shared';
import {
  buildStructureTree,
  containerChildGroups,
  displayLabel,
  elementIcon,
  isRequired,
  type EditorElement,
  type StructureNode,
} from './field-element';
import { cidFor } from './group-tree';

export interface StructureTreeProps {
  elements: EditorElement[];
  selectedCid: string | null;
  /** Set of cids that currently carry an invalid expression. */
  issueCids: ReadonlySet<string>;
  /** Disable drag reorder (e.g. read-only historical preview). */
  readOnly?: boolean;
  onSelect: (cid: string) => void;
  /** Reorder by moving `fromCid` to the position of `toCid` (flat list). */
  onReorder: (fromCid: string, toCid: string) => void;
}

export function StructureTree({
  elements,
  selectedCid,
  issueCids,
  readOnly = false,
  onSelect,
  onReorder,
}: StructureTreeProps) {
  const t = useTranslations('formEngine.editor');
  const tree = buildStructureTree(elements);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // SortableContext spans the full flat order (sections + leaves) so a field can
  // be dragged across section boundaries.
  const orderedCids = elements.map((e) => e.cid);

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    onReorder(String(active.id), String(over.id));
  }

  return (
    <div className="fe-ed-pane is-structure">
      <div className="fe-ed-pane-header">
        <i className="pi pi-sitemap" aria-hidden style={{ color: 'var(--fe-ink-3)' }} />
        <span className="fe-ed-pane-title">{t('structure')}</span>
      </div>
      <div className="fe-ed-pane-scroll">
        {elements.length === 0 ? (
          <div className="fe-ed-empty">
            <i className="pi pi-sitemap" aria-hidden />
            <span className="fe-ed-empty-text">{t('emptyForm')}</span>
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext items={orderedCids} strategy={verticalListSortingStrategy}>
              {tree.map((node, i) => (
                <StructureTreeNode
                  key={node.cid ?? `top-${i}`}
                  node={node}
                  selectedCid={selectedCid}
                  issueCids={issueCids}
                  readOnly={readOnly}
                  onSelect={onSelect}
                  untitledSection={t('untitledSection')}
                  untitledField={t('untitledField')}
                  collapseLabel={t('collapse')}
                  expandLabel={t('expand')}
                  dragLabel={t('dragToReorder')}
                />
              ))}
            </SortableContext>
          </DndContext>
        )}
      </div>
    </div>
  );
}

function StructureTreeNode({
  node,
  selectedCid,
  issueCids,
  readOnly,
  onSelect,
  untitledSection,
  untitledField,
  collapseLabel,
  expandLabel,
  dragLabel,
}: {
  node: StructureNode;
  selectedCid: string | null;
  issueCids: ReadonlySet<string>;
  readOnly: boolean;
  onSelect: (cid: string) => void;
  untitledSection: string;
  untitledField: string;
  collapseLabel: string;
  expandLabel: string;
  dragLabel: string;
}) {
  const [open, setOpen] = useState(true);
  const tContainer = useTranslations('formEngine.editor.container');

  const fieldRows = node.fields.map((f) =>
    isAuthoringContainer(f.element) ? (
      <div key={f.cid} className="fe-ed-tree-group">
        <LeafRow
          row={f}
          selected={selectedCid === f.cid}
          hasIssue={false}
          readOnly={readOnly}
          onSelect={onSelect}
          untitledField={untitledField}
          dragLabel={dragLabel}
          labelOverride={tContainer(f.element.type)}
        />
        <div className="fe-ed-tree-group-children">
          {containerChildGroups(f.element)
            .flat()
            .map((child) => (
              <StructureChild
                key={cidFor(child)}
                element={child}
                selectedCid={selectedCid}
                issueCids={issueCids}
                onSelect={onSelect}
                untitledField={untitledField}
                tContainer={tContainer}
              />
            ))}
        </div>
      </div>
    ) : (
      <LeafRow
        key={f.cid}
        row={f}
        selected={selectedCid === f.cid}
        hasIssue={issueCids.has(f.cid)}
        readOnly={readOnly}
        onSelect={onSelect}
        untitledField={untitledField}
        dragLabel={dragLabel}
      />
    ),
  );

  // Implicit top-level group (no section sentinel) — render its leaves flat.
  if (node.section === null) {
    return <div className="fe-ed-tree-section">{fieldRows}</div>;
  }

  const sectionCid = node.cid as string;
  const label = displayLabel(node.section) || untitledSection;

  return (
    <div className="fe-ed-tree-section">
      <SectionRow
        cid={sectionCid}
        label={label}
        selected={selectedCid === sectionCid}
        open={open}
        readOnly={readOnly}
        onSelect={onSelect}
        onToggle={() => setOpen((o) => !o)}
        collapseLabel={collapseLabel}
        expandLabel={expandLabel}
        dragLabel={dragLabel}
      />
      {open && <div className="fe-ed-tree-children">{fieldRows}</div>}
    </div>
  );
}

function SectionRow({
  cid,
  label,
  selected,
  open,
  readOnly,
  onSelect,
  onToggle,
  collapseLabel,
  expandLabel,
  dragLabel,
}: {
  cid: string;
  label: string;
  selected: boolean;
  open: boolean;
  readOnly: boolean;
  onSelect: (cid: string) => void;
  onToggle: () => void;
  collapseLabel: string;
  expandLabel: string;
  dragLabel: string;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: cid, disabled: readOnly });

  return (
    // biome-ignore lint/a11y/useSemanticElements: a section row hosts nested collapse/drag <button>s, so the outer node can't itself be a <button>
    <div
      ref={setNodeRef}
      className={`fe-ed-tree-row is-section${selected ? ' is-selected' : ''}`}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
      role="button"
      tabIndex={0}
      onClick={() => onSelect(cid)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(cid);
        }
      }}
      aria-current={selected}
    >
      <button
        type="button"
        className="fe-ed-tree-handle"
        aria-label={dragLabel}
        disabled={readOnly}
        onClick={(e) => e.stopPropagation()}
        {...attributes}
        {...listeners}
      >
        <i className="pi pi-bars" aria-hidden style={{ fontSize: 11 }} />
      </button>
      <Button
        type="button"
        text
        rounded
        size="small"
        className="fe-ed-tree-toggle"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        aria-label={open ? collapseLabel : expandLabel}
        aria-expanded={open}
        icon={open ? 'pi pi-chevron-down' : 'pi pi-chevron-right'}
      />
      <span className="fe-ed-tree-label">{label}</span>
    </div>
  );
}

function LeafRow({
  row,
  selected,
  hasIssue,
  readOnly,
  onSelect,
  untitledField,
  dragLabel,
  labelOverride,
}: {
  row: EditorElement;
  selected: boolean;
  hasIssue: boolean;
  readOnly: boolean;
  onSelect: (cid: string) => void;
  untitledField: string;
  dragLabel: string;
  /** Explicit label (e.g. a container's type name) — falls back to the element's. */
  labelOverride?: string;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: row.cid, disabled: readOnly });
  const required = isRequired(row.element);
  const label = labelOverride || displayLabel(row.element) || untitledField;

  return (
    <div
      ref={setNodeRef}
      className={`fe-ed-tree-row is-leaf${selected ? ' is-selected' : ''}`}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
    >
      <button
        type="button"
        className="fe-ed-tree-handle"
        aria-label={dragLabel}
        disabled={readOnly}
        {...attributes}
        {...listeners}
      >
        <i className="pi pi-bars" aria-hidden style={{ fontSize: 11 }} />
      </button>
      {/* Leaf row main surface stays a native <button> — multi-element content
        * (icon, label, required marker, issue dot) doesn't fit a PR Button. */}
      <button
        type="button"
        className="fe-ed-tree-main"
        onClick={() => onSelect(row.cid)}
        aria-current={selected}
      >
        <i
          className={`${elementIcon(row.element)} fe-ed-tree-type-icon`}
          aria-hidden
          style={{ fontSize: 12 }}
        />
        <span className="fe-ed-tree-label">{label}</span>
        {required && (
          <span className="fe-ed-tree-req" aria-hidden>
            *
          </span>
        )}
        {isLeafField(row.element) && hasIssue && (
          <span className="fe-ed-tree-issue" aria-hidden />
        )}
      </button>
    </div>
  );
}

/**
 * A nested child row inside a container group in the structure tree. Selectable
 * (clicking resolves the nested element via the editor's `findLoc`) but not
 * draggable — full nested DnD lives in the center Fields list. Recurses for
 * nested containers.
 */
function StructureChild({
  element,
  selectedCid,
  issueCids,
  onSelect,
  untitledField,
  tContainer,
}: {
  element: FormElement;
  selectedCid: string | null;
  issueCids: ReadonlySet<string>;
  onSelect: (cid: string) => void;
  untitledField: string;
  tContainer: (key: string) => string;
}) {
  const id = cidFor(element);
  const selected = selectedCid === id;

  if (isAuthoringContainer(element)) {
    return (
      <div className="fe-ed-tree-group">
        <button
          type="button"
          className={`fe-ed-tree-child${selected ? ' is-selected' : ''}`}
          onClick={() => onSelect(id)}
          aria-current={selected}
        >
          <i
            className={`${elementIcon(element)} fe-ed-tree-type-icon`}
            aria-hidden
            style={{ fontSize: 12 }}
          />
          <span className="fe-ed-tree-label">{tContainer(element.type)}</span>
        </button>
        <div className="fe-ed-tree-group-children">
          {containerChildGroups(element)
            .flat()
            .map((c) => (
              <StructureChild
                key={cidFor(c)}
                element={c}
                selectedCid={selectedCid}
                issueCids={issueCids}
                onSelect={onSelect}
                untitledField={untitledField}
                tContainer={tContainer}
              />
            ))}
        </div>
      </div>
    );
  }

  const required = isRequired(element);
  const label = displayLabel(element) || untitledField;
  const hasIssue = issueCids.has(id);
  return (
    <button
      type="button"
      className={`fe-ed-tree-child${selected ? ' is-selected' : ''}`}
      onClick={() => onSelect(id)}
      aria-current={selected}
    >
      <i
        className={`${elementIcon(element)} fe-ed-tree-type-icon`}
        aria-hidden
        style={{ fontSize: 12 }}
      />
      <span className="fe-ed-tree-label">{label}</span>
      {required && (
        <span className="fe-ed-tree-req" aria-hidden>
          *
        </span>
      )}
      {isLeafField(element) && hasIssue && (
        <span className="fe-ed-tree-issue" aria-hidden />
      )}
    </button>
  );
}
