'use client';
// [WIZ-EPIC]
import React, { useState } from 'react';
import {
  DndContext,
  closestCenter,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import type { WizardColumn } from '../wizard.types';
import { CalcColumnDialog } from './CalcColumnDialog';

const TYPE_VALUES = ['text', 'number', 'date', 'currency', 'boolean'] as const;

const CURRENCY_OPTIONS = [
  { label: 'USD', value: 'USD' },
  { label: 'EUR', value: 'EUR' },
  { label: 'ARS', value: 'ARS' },
  { label: 'BRL', value: 'BRL' },
  { label: 'GBP', value: 'GBP' },
  { label: 'MXN', value: 'MXN' },
  { label: 'CLP', value: 'CLP' },
  { label: 'COP', value: 'COP' },
  { label: 'PEN', value: 'PEN' },
];

function getSampleValue(col: WizardColumn, sampleData?: Record<string, unknown>[]): string {
  if (!sampleData || sampleData.length === 0) return '—';
  const val = sampleData[0]?.[col.key];
  if (val === null || val === undefined) return '—';
  return String(val).slice(0, 30);
}

// ── Sortable row ──────────────────────────────────────────────────────────────

function SortableColumnRow({
  col,
  sampleData,
  showDelete,
  typeOptions,
  onUpdate,
  onDelete,
  onEdit,
}: {
  col: WizardColumn;
  sampleData?: Record<string, unknown>[];
  showDelete: boolean;
  typeOptions: { label: string; value: string }[];
  onUpdate: (patch: Partial<WizardColumn>) => void;
  onDelete: () => void;
  onEdit?: () => void;
}) {
  const tc = useTranslations('reports.wizard.columnManager');
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: col.key });

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : col.visible ? 1 : 0.45,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 8px',
        background: isDragging ? 'var(--color-surface-secondary, #f9fafb)' : 'var(--color-surface, #fff)',
        border: '1px solid var(--color-border, #e5e7eb)',
        borderRadius: 8,
        marginBottom: 4,
      }}
    >
      {/* Drag handle */}
      <span
        {...listeners}
        style={{ cursor: 'grab', color: 'var(--color-faint, #9ca3af)', padding: '0 2px', flexShrink: 0, touchAction: 'none' }}
        title={tc('dragToReorder')}
      >
        <i className="pi pi-bars" style={{ fontSize: 12 }} />
      </span>

      {/* Visibility */}
      <input
        type="checkbox"
        checked={col.visible}
        onChange={(e) => onUpdate({ visible: e.target.checked })}
        title={tc('visibility')}
        style={{ cursor: 'pointer', flexShrink: 0 }}
      />

      {/* Label editable */}
      <InputText
        value={col.label}
        onChange={(e) => onUpdate({ label: e.target.value })}
        placeholder={col.key}
        style={{ flex: '1 1 120px', height: 28, fontSize: 12, padding: '0 8px' }}
      />

      {/* Type selector */}
      <Dropdown
        value={col.type}
        options={typeOptions}
        onChange={(e) => onUpdate({ type: e.value as WizardColumn['type'], currencyCode: e.value === 'currency' ? (col.currencyCode ?? 'USD') : undefined })}
        style={{ flex: '0 0 110px', height: 28, fontSize: 12 }}
        pt={{ input: { style: { height: 26, padding: '0 8px', fontSize: 12 } } }}
      />
      {/* Currency code — only when the type is currency */}
      {col.type === 'currency' && (
        <Dropdown
          value={col.currencyCode ?? 'USD'}
          options={CURRENCY_OPTIONS}
          onChange={(e) => onUpdate({ currencyCode: e.value as string })}
          style={{ flex: '0 0 70px', height: 28, fontSize: 12 }}
          pt={{ input: { style: { height: 26, padding: '0 6px', fontSize: 11 } } }}
        />
      )}

      {/* Sample value */}
      <span
        style={{
          flex: '0 0 90px',
          fontSize: 11,
          color: 'var(--color-faint, #9ca3af)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          fontFamily: 'monospace',
        }}
        title={getSampleValue(col, sampleData)}
      >
        {getSampleValue(col, sampleData)}
      </span>

      {/* Edit expression — calculated columns re-open the dialog to change the formula */}
      {col.isCalculated && onEdit && (
        <button
          type="button"
          onClick={onEdit}
          style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-primary, #2563eb)', padding: '0 2px', flexShrink: 0 }}
          title={tc('editColumn')}
        >
          <i className="pi pi-pencil" style={{ fontSize: 11 }} />
        </button>
      )}

      {/* Delete — static-data columns, or any calculated column the user added */}
      {(showDelete || col.isCalculated) && (
        <button
          type="button"
          onClick={onDelete}
          style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-danger, #dc2626)', padding: '0 2px', flexShrink: 0 }}
          title={tc('deleteColumn')}
        >
          <i className="pi pi-trash" style={{ fontSize: 11 }} />
        </button>
      )}

      {/* Calculated badge */}
      {col.isCalculated && (
        <span style={{ fontSize: 10, background: 'color-mix(in srgb, var(--color-primary) 14%, var(--color-surface, #fff))', color: 'var(--color-primary, #2563eb)', borderRadius: 4, padding: '1px 5px', flexShrink: 0 }}>
          ∑
        </span>
      )}
    </div>
  );
}
// CalcColumnDialog is now in its own file — see ./CalcColumnDialog.tsx

// ── Main component ────────────────────────────────────────────────────────────

export interface ColumnManagerProps {
  columns: WizardColumn[];
  onChange: (cols: WizardColumn[]) => void;
  sampleData?: Record<string, unknown>[];
  showDelete?: boolean;
}

export function ColumnManager({ columns, onChange, sampleData, showDelete = false }: ColumnManagerProps) {
  const [calcOpen, setCalcOpen] = useState(false);
  // The calculated column being edited (null → the dialog creates a new one).
  const [editingCol, setEditingCol] = useState<WizardColumn | null>(null);
  const t = useTranslations('reports.wizard');
  const tc = useTranslations('reports.wizard.columnManager');
  const typeOptions = TYPE_VALUES.map((v) => ({ label: tc(`types.${v}`), value: v }));

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
  );

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIdx = columns.findIndex((c) => c.key === active.id);
      const newIdx = columns.findIndex((c) => c.key === over.id);
      onChange(arrayMove(columns, oldIdx, newIdx));
    }
  }

  function updateColumn(key: string, patch: Partial<WizardColumn>) {
    onChange(columns.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  }

  function deleteColumn(key: string) {
    onChange(columns.filter((c) => c.key !== key));
  }

  // Add a new calculated column, or replace the edited one in place (matched by key).
  function upsertCalcColumn(col: WizardColumn) {
    onChange(
      columns.some((c) => c.key === col.key)
        ? columns.map((c) => (c.key === col.key ? col : c))
        : [...columns, col],
    );
  }

  function openAddCalc() {
    setEditingCol(null);
    setCalcOpen(true);
  }

  function openEditCalc(col: WizardColumn) {
    setEditingCol(col);
    setCalcOpen(true);
  }

  function closeCalc() {
    setCalcOpen(false);
    setEditingCol(null);
  }

  const visibleCount = columns.filter((c) => c.visible).length;

  if (columns.length === 0) {
    return (
      <div className="text-center py-8 text-[var(--color-faint)] text-sm italic border border-dashed border-[var(--color-border)] rounded-lg">
        {t('columnsEmpty')}
      </div>
    );
  }

  return (
    <div>
      {/* Header row */}
      <div style={{ display: 'flex', gap: 8, padding: '0 8px 6px', fontSize: 11, color: 'var(--color-faint, #9ca3af)', fontWeight: 600 }}>
        <span style={{ width: 16 }} />
        <span style={{ width: 16 }} />
        <span style={{ flex: '1 1 120px' }}>{tc('columnName')}</span>
        <span style={{ flex: '0 0 110px' }}>{tc('type')}</span>
        <span style={{ flex: '0 0 90px' }}>{tc('sample')}</span>
        {showDelete && <span style={{ width: 20 }} />}
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={columns.map((c) => c.key)} strategy={verticalListSortingStrategy}>
          {columns.map((col) => (
            <SortableColumnRow
              key={col.key}
              col={col}
              sampleData={sampleData}
              showDelete={showDelete}
              typeOptions={typeOptions}
              onUpdate={(patch) => updateColumn(col.key, patch)}
              onDelete={() => deleteColumn(col.key)}
              onEdit={col.isCalculated ? () => openEditCalc(col) : undefined}
            />
          ))}
        </SortableContext>
      </DndContext>

      {/* Footer */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
        <span style={{ fontSize: 11, color: 'var(--color-faint, #9ca3af)' }}>
          {tc('visibleCount', { visible: visibleCount, total: columns.length })}
        </span>
        <Button
          label={tc('addCalculatedColumn')}
          text
          size="small"
          style={{ fontSize: 12 }}
          onClick={openAddCalc}
        />
      </div>

      <CalcColumnDialog
        open={calcOpen}
        columns={columns}
        sampleData={sampleData}
        editing={editingCol}
        onConfirm={upsertCalcColumn}
        onHide={closeCalc}
      />
    </div>
  );
}
