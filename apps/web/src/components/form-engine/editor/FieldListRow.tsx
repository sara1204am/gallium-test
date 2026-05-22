'use client';

// Form Engine editor — one row in the draggable field list.
//
// FE-5 (editor canvas). A single `@dnd-kit/sortable` sortable row — either a
// leaf field or a section sentinel. Renders the type icon, label, validity
// badge, and per-row actions (duplicate / delete / nudge).

import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { isSectionSentinel } from '@ga10/shared';
import { displayLabel, elementIcon, type EditorElement } from './field-element';

interface FieldListRowProps {
  row: EditorElement;
  index: number;
  total: number;
  selected: boolean;
  /** True when an `${ref}`/required issue was detected on this field. */
  hasIssue: boolean;
  onSelect: (cid: string) => void;
  onDuplicate: (cid: string) => void;
  onRemove: (cid: string) => void;
  onNudge: (cid: string, direction: -1 | 1) => void;
  disabled?: boolean;
}

/** A sortable field-list row in the editor canvas. */
export function FieldListRow({
  row,
  index,
  total,
  selected,
  hasIssue,
  onSelect,
  onDuplicate,
  onRemove,
  onNudge,
  disabled,
}: FieldListRowProps) {
  const t = useTranslations('formEngine.editor');
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: row.cid, disabled });

  const isSection = isSectionSentinel(row.element);
  const label = displayLabel(row.element);
  const typeLabel = isSection ? t('sectionBreak') : row.element.type;

  return (
    <li
      ref={setNodeRef}
      style={{
        ...styles.row,
        ...(isSection ? styles.sectionRow : {}),
        ...(selected ? styles.rowSelected : {}),
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
      data-testid={`fe-field-row-${row.cid}`}
      aria-current={selected}
    >
      <button
        type="button"
        className="fe-drag-handle"
        style={styles.handle}
        aria-label={t('dragToReorder')}
        {...attributes}
        {...listeners}
        disabled={disabled}
      >
        <i className="pi pi-bars" aria-hidden style={styles.handleIcon} />
      </button>

      <button
        type="button"
        style={styles.main}
        onClick={() => onSelect(row.cid)}
        aria-label={t('selectField', { name: label || typeLabel })}
      >
        <i className={elementIcon(row.element)} aria-hidden style={styles.typeIcon} />
        <span style={styles.labelBox}>
          <span style={styles.label}>{label || t('untitledField')}</span>
          <span style={styles.type}>{typeLabel}</span>
        </span>
        {hasIssue && (
          <i
            className="pi pi-exclamation-triangle"
            style={styles.issueIcon}
            aria-label={t('hasIssue')}
            role="img"
          />
        )}
      </button>

      <span style={styles.actions}>
        <Button
          type="button"
          icon="pi pi-arrow-up"
          rounded
          text
          size="small"
          disabled={disabled || index === 0}
          onClick={() => onNudge(row.cid, -1)}
          aria-label={t('moveUp')}
        />
        <Button
          type="button"
          icon="pi pi-arrow-down"
          rounded
          text
          size="small"
          disabled={disabled || index === total - 1}
          onClick={() => onNudge(row.cid, 1)}
          aria-label={t('moveDown')}
        />
        <Button
          type="button"
          icon="pi pi-copy"
          rounded
          text
          size="small"
          disabled={disabled}
          onClick={() => onDuplicate(row.cid)}
          aria-label={t('duplicate')}
        />
        <Button
          type="button"
          icon="pi pi-trash"
          rounded
          text
          size="small"
          severity="danger"
          disabled={disabled}
          onClick={() => onRemove(row.cid)}
          aria-label={t('delete')}
        />
      </span>
    </li>
  );
}

const styles: Record<string, React.CSSProperties> = {
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    padding: '4px 6px',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    background: 'var(--color-bg)',
  },
  sectionRow: {
    background: 'var(--color-bg-2)',
    borderInlineStart: '3px solid var(--color-primary)',
  },
  rowSelected: {
    // Use the `border` shorthand (not longhand `borderColor`) so it doesn't
    // conflict with the base row's `border` shorthand on re-render — mixing
    // shorthand + longhand for the same box triggers a React styling warning.
    border: '1px solid var(--color-primary)',
    boxShadow: '0 0 0 1px var(--color-primary)',
  },
  handle: {
    background: 'transparent',
    border: 'none',
    cursor: 'grab',
    padding: 2,
    display: 'flex',
    color: 'var(--color-muted)',
  },
  handleIcon: { fontSize: 18 },
  main: {
    flex: 1,
    minWidth: 0,
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    background: 'transparent',
    border: 'none',
    cursor: 'pointer',
    padding: '4px 2px',
    textAlign: 'start',
  },
  typeIcon: { fontSize: 18, color: 'var(--color-muted)', flexShrink: 0 },
  labelBox: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  label: {
    fontSize: 13,
    fontWeight: 500,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  type: { fontSize: 11, color: 'var(--color-muted)' },
  issueIcon: {
    fontSize: 16,
    color: 'var(--color-danger)',
    marginInlineStart: 'auto',
  },
  actions: { display: 'flex', alignItems: 'center', flexShrink: 0 },
};
