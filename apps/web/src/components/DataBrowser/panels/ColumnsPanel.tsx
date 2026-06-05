'use client';

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Modal, Switch, Tag } from '@/components/databrowser-ui';
import { Icon } from '../../alerts/Icon';
import type { BrowserColumn, Row } from '../types';

// ─── Columns panel (visibility / pin / drag-to-reorder) modal ──────────────────
// Faithful port of the prototype `ColumnsPanel` (tmp/databrowser-2 panels.jsx):
// a vertical list of draggable rows with a drag handle, label, pin-to-freeze
// button and a visibility Switch (or a "required" Tag for the locked column).
// State is local + apply: Cancel discards, Apply commits via `onApply`.
//
// `ColumnDef` has no `locked` field (see ../types) and the task forbids adding
// one, so the LOCKED/required column is the FIRST column (index 0) — the primary
// name column. It can never be hidden or unpinned.

interface ColumnsPanelProps<R extends Row> {
  columns: BrowserColumn<R>[];
  onClose: () => void;
  onApply: (orderedKeys: string[], hiddenKeys: string[], pinnedKeys: string[]) => void;
}

export function ColumnsPanel<R extends Row>({ columns, onClose, onApply }: ColumnsPanelProps<R>) {
  const t = useTranslations('dataBrowser');

  // The first column is the locked / required primary column.
  const lockedKey = columns[0]?.key;

  const byKey = useMemo(() => {
    const map = new Map<string, BrowserColumn<R>>();
    for (const c of columns) map.set(c.key, c);
    return map;
  }, [columns]);

  // ── Local working state derived from the incoming columns ──
  const [order, setOrder] = useState<string[]>(() => columns.map((c) => c.key));
  const [hidden, setHidden] = useState<string[]>(() =>
    columns.filter((c) => c.hidden).map((c) => c.key),
  );
  const [pinned, setPinned] = useState<string[]>(() =>
    columns.filter((c) => c.pinned === 'left').map((c) => c.key),
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function toggleVisibility(key: string) {
    setHidden((h) => (h.includes(key) ? h.filter((k) => k !== key) : [...h, key]));
  }

  function togglePin(key: string) {
    setPinned((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setOrder((ord) => {
      const from = ord.indexOf(String(active.id));
      const to = ord.indexOf(String(over.id));
      if (from === -1 || to === -1) return ord;
      return arrayMove(ord, from, to);
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('columnsBtn')}
      sub={t('column.panelHint')}
      icon="menu"
      size="md"
      footer={
        <>
          <button
            type="button"
            onClick={() => setHidden([])}
            className="g-btn g-btn-sm g-btn-text"
          >
            {t('column.showAll')}
          </button>
          <span className="spacer" />
          <button type="button" onClick={onClose} className="g-btn g-btn-sm g-btn-secondary">
            {t('column.cancel')}
          </button>
          <button
            type="button"
            onClick={() => {
              onApply(order, hidden, pinned);
              onClose();
            }}
            className="g-btn g-btn-sm g-btn-primary"
          >
            {t('column.apply')}
          </button>
        </>
      }
    >
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={order} strategy={verticalListSortingStrategy}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {order.map((key) => {
              const col = byKey.get(key);
              if (!col) return null;
              return (
                <ColumnRow
                  key={key}
                  columnKey={key}
                  label={col.header}
                  visible={!hidden.includes(key)}
                  pinned={pinned.includes(key)}
                  locked={key === lockedKey}
                  onToggleVisibility={() => toggleVisibility(key)}
                  onTogglePin={() => togglePin(key)}
                  freezeTitle={t('column.freezeLeft')}
                  unfreezeTitle={t('column.unfreeze')}
                  requiredTag={t('column.required')}
                  visibleLabel={t('column.visible')}
                  hiddenLabel={t('column.hidden')}
                  dragLabel={t('column.dragReorder')}
                />
              );
            })}
          </div>
        </SortableContext>
      </DndContext>
    </Modal>
  );
}

// ─── Single sortable row ───────────────────────────────────────────────────────

interface ColumnRowProps {
  columnKey: string;
  label: string;
  visible: boolean;
  pinned: boolean;
  locked: boolean;
  onToggleVisibility: () => void;
  onTogglePin: () => void;
  freezeTitle: string;
  unfreezeTitle: string;
  requiredTag: string;
  visibleLabel: string;
  hiddenLabel: string;
  dragLabel: string;
}

function ColumnRow({
  columnKey,
  label,
  visible,
  pinned,
  locked,
  onToggleVisibility,
  onTogglePin,
  freezeTitle,
  unfreezeTitle,
  requiredTag,
  visibleLabel,
  hiddenLabel,
  dragLabel,
}: ColumnRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } =
    useSortable({ id: columnKey });

  const highlight = isDragging || isOver;

  // Constrain the drag transform to the vertical axis (the list is 1-D).
  const verticalTransform = transform ? { ...transform, x: 0 } : transform;

  return (
    <div
      ref={setNodeRef}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 11,
        padding: '9px 11px',
        borderRadius: 8,
        border: `1px solid ${highlight ? 'var(--g-primary)' : 'var(--g-border)'}`,
        background: highlight ? 'var(--g-primary-soft)' : 'var(--g-surface)',
        transform: CSS.Transform.toString(verticalTransform),
        transition,
        opacity: isDragging ? 0.85 : 1,
      }}
    >
      <button
        type="button"
        className="pi pi-bars"
        aria-label={dragLabel}
        title={dragLabel}
        {...attributes}
        {...listeners}
        style={{
          border: 'none',
          background: 'none',
          padding: 0,
          color: 'var(--g-subtle)',
          fontSize: 14,
          flexShrink: 0,
          cursor: 'grab',
          touchAction: 'none',
        }}
      />
      <span
        style={{
          flex: '1 1 auto',
          fontSize: 13.5,
          fontWeight: 500,
          color: visible ? 'var(--g-text)' : 'var(--g-muted)',
        }}
      >
        {label}
      </span>
      <button
        type="button"
        className={`g-colrow-pin${pinned ? ' on' : ''}`}
        onClick={onTogglePin}
        disabled={locked}
        title={pinned ? unfreezeTitle : freezeTitle}
        aria-label={pinned ? unfreezeTitle : freezeTitle}
        aria-pressed={pinned}
        style={locked ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
      >
        <Icon name="pin" size={15} />
      </button>
      {locked ? (
        <Tag tone="outline">{requiredTag}</Tag>
      ) : (
        <Switch
          checked={visible}
          onChange={onToggleVisibility}
          ariaLabel={visible ? visibleLabel : hiddenLabel}
        />
      )}
    </div>
  );
}
