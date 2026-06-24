'use client';

// Form Engine — Editor field-list row (spec §6.3).
//
// One `@dnd-kit/sortable` sortable row in the center Fields list — either a leaf
// field or a section sentinel. Renders the drag handle, type icon, label + key
// (and catalog tag / required marker), a red issue badge when an expression on
// this field is invalid, and the per-row actions Move up / Move down /
// Duplicate / Delete. Selecting the row syncs the structure tree + detail pane.

import { memo } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Checkbox } from 'primereact/checkbox';
import { isAuthoringContainer, isLeafField, isSectionSentinel } from '@ga10/shared';
import {
  displayLabel,
  elementIcon,
  fieldTypeLabelKey,
  flattenContainer,
  isRequired,
  type EditorElement,
} from './field-element';

export interface FieldListRowProps {
  row: EditorElement;
  index: number;
  total: number;
  selected: boolean;
  /** True when an `${ref}` issue was detected on this field. */
  hasIssue: boolean;
  /** Catalog display name when the field is catalog-bound (else null). */
  catalogName: string | null;
  /** Disable drag reorder (e.g. while searching, or read-only). */
  reorderDisabled: boolean;
  readOnly: boolean;
  /** Nesting depth (0 top-level, 1 inside a container group). */
  depth?: number;
  /** Render the bulk-select checkbox (multi-select mode). */
  bulkSelectable?: boolean;
  /** Whether this row is part of the current bulk selection. */
  bulkSelected?: boolean;
  /** Toggle this row's membership in the bulk selection. */
  onToggleBulk?: (cid: string) => void;
  onSelect: (cid: string) => void;
  onDuplicate: (cid: string) => void;
  onRemove: (cid: string) => void;
  onMove: (cid: string, direction: -1 | 1) => void;
  /** Flatten this container row back to top-level (containers only). */
  onUngroup?: (cid: string) => void;
}

function FieldListRowComponent({
  row,
  index,
  total,
  selected,
  hasIssue,
  catalogName,
  reorderDisabled,
  readOnly,
  depth = 0,
  bulkSelectable = false,
  bulkSelected = false,
  onToggleBulk,
  onSelect,
  onDuplicate,
  onRemove,
  onMove,
  onUngroup,
}: FieldListRowProps) {
  const t = useTranslations('formEngine.editor');
  const tType = useTranslations('formEngine.editor.fieldType');
  const tContainer = useTranslations('formEngine.editor.container');
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: row.cid, disabled: reorderDisabled });

  const container = isAuthoringContainer(row.element) ? row.element : null;
  const section = isSectionSentinel(row.element);
  const leaf = isLeafField(row.element) ? row.element : null;
  const childCount = container ? flattenContainer(container).length : 0;
  const label = container
    ? tContainer(container.type)
    : displayLabel(row.element);
  const typeLabel = container
    ? t('container.childCount', { count: childCount })
    : section
      ? t('sectionBreak')
      : tType(fieldTypeLabelKey(row.element.type));
  const required = isRequired(row.element);

  return (
    // biome-ignore lint/a11y/useSemanticElements: rows render inside group wrappers (not as direct <ul> children), so role="listitem" is used instead of <li>
    <div
      role="listitem"
      ref={setNodeRef}
      className={`fe-ed-row${section ? ' is-section' : ''}${
        container ? ' is-container' : ''
      }${depth > 0 ? ' is-nested' : ''}${selected ? ' is-selected' : ''}${
        bulkSelected ? ' is-bulk-selected' : ''
      }`}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
      data-testid={`fe-ed-row-${row.cid}`}
      aria-current={selected}
    >
      {bulkSelectable && (
        <span className="fe-ed-row-check">
          <Checkbox
            checked={bulkSelected}
            disabled={readOnly}
            onChange={() => onToggleBulk?.(row.cid)}
            aria-label={t('bulk.selectRow', { name: label || typeLabel })}
          />
        </span>
      )}
      {/*
        * Drag handle stays as a native `<button>` because it forwards
        * @dnd-kit/sortable's spread of `attributes`/`listeners` (pointer,
        * keyboard, aria-roledescription) — wrapping it in PR `Button`
        * would intercept those handlers and break sortable reordering.
        */}
      <button
        type="button"
        className="fe-ed-row-handle"
        aria-label={t('dragToReorder')}
        disabled={reorderDisabled}
        {...attributes}
        {...listeners}
      >
        <i className="pi pi-bars" aria-hidden style={{ fontSize: 13 }} />
      </button>

      <i
        className={`fe-ed-row-type-icon ${elementIcon(row.element)}`}
        aria-hidden
        style={{ fontSize: 14 }}
      />

      {/*
        * Row main surface stays as a native `<button>` — it's a large
        * multi-row clickable area (label, key, type, catalog tag, issue
        * badge) that doesn't fit PR `Button`'s single-line flex layout.
        * The accompanying per-row action buttons (Move/Duplicate/Delete)
        * are PR `Button`s.
        */}
      <button
        type="button"
        className="fe-ed-row-main"
        onClick={() => onSelect(row.cid)}
        aria-label={t('selectField', { name: label || typeLabel })}
      >
        <span className="fe-ed-row-label-line">
          <span className="fe-ed-row-label">{label || t('untitledField')}</span>
          {required && (
            <span className="fe-ed-row-req" aria-hidden>
              *
            </span>
          )}
        </span>
        <span className="fe-ed-row-sub">
          {container ? (
            <span className="fe-ed-row-type-tag">{typeLabel}</span>
          ) : section ? (
            <span className="fe-ed-row-type-tag">{t('sectionBreak')}</span>
          ) : (
            <>
              <span className="fe-ed-row-key">{leaf?.key}</span>
              <span aria-hidden>·</span>
              <span>{typeLabel}</span>
              {catalogName && (
                <>
                  <span aria-hidden>·</span>
                  <span className="fe-ed-row-catalog">
                    <i className="pi pi-tag" aria-hidden style={{ fontSize: 10 }} />
                    {catalogName}
                  </span>
                </>
              )}
              {hasIssue && (
                <>
                  <span aria-hidden>·</span>
                  <span
                    className="fe-ed-row-issue"
                    role="img"
                    aria-label={t('hasIssue')}
                  >
                    <i
                      className="pi pi-exclamation-triangle"
                      aria-hidden
                      style={{ fontSize: 10 }}
                    />
                  </span>
                </>
              )}
            </>
          )}
        </span>
      </button>

      <span className="fe-ed-row-actions">
        {container && onUngroup && (
          <Button
            type="button"
            icon="pi pi-arrows-out"
            rounded
            text
            size="small"
            disabled={readOnly}
            onClick={() => onUngroup(row.cid)}
            aria-label={t('container.ungroup')}
            tooltip={t('container.ungroup')}
          />
        )}
        <Button
          type="button"
          icon="pi pi-arrow-up"
          rounded
          text
          size="small"
          disabled={readOnly || index === 0}
          onClick={() => onMove(row.cid, -1)}
          aria-label={t('moveUp')}
        />
        <Button
          type="button"
          icon="pi pi-arrow-down"
          rounded
          text
          size="small"
          disabled={readOnly || index === total - 1}
          onClick={() => onMove(row.cid, 1)}
          aria-label={t('moveDown')}
        />
        <Button
          type="button"
          icon="pi pi-copy"
          rounded
          text
          size="small"
          disabled={readOnly}
          onClick={() => onDuplicate(row.cid)}
          aria-label={t('duplicate')}
        />
        <Button
          type="button"
          icon="pi pi-trash"
          rounded
          text
          severity="danger"
          size="small"
          disabled={readOnly}
          onClick={() => onRemove(row.cid)}
          aria-label={t('delete')}
        />
      </span>
    </div>
  );
}

// Memoized so rows don't re-render on every parent (FieldList) render — only
// when their own props change. Relies on FieldList passing stable callbacks
// (props are forwarded as-is; `onToggleBulk` is a `useCallback`).
export const FieldListRow = memo(FieldListRowComponent);
