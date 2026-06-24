'use client';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputNumber } from 'primereact/inputnumber';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Dropdown } from 'primereact/dropdown';
import { ToggleButton } from 'primereact/togglebutton';
import { Tooltip } from 'primereact/tooltip';
import type { CanvasElement, Datasource, ColorRule, ConditionalFormat } from '@ga10/shared';
import type { CanvasAction } from '@/hooks/useReportCanvas';
import { CalcColumnDialog } from '@/components/reports/wizard/shared/CalcColumnDialog';
import type { WizardColumn } from '@/components/reports/wizard/wizard.types';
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

type T = ReturnType<typeof useTranslations<'reports.designer.properties'>>;

interface PropertiesPanelProps {
  selectedElements: CanvasElement[];
  pageId: string;
  dispatch: React.Dispatch<CanvasAction>;
  firstRender?: boolean;
  datasources?: Datasource[];
  onUpdateDatasource?: (ds: Datasource) => void;
}

// Column definition stored in props.columns for table elements
interface TableColumn {
  id: string;
  field: string;
  header: string;
  width?: number;
  format?: 'text' | 'number' | 'date' | 'currency';
  visible?: boolean;
  color?: string;
  backgroundColor?: string;
  /** Calculated columns carry a `{{field}}`-arithmetic expression (evaluated per row). */
  expression?: string;
  /** Conditional text color: first matching rule wins (e.g. "{{value}} < 0" → red). */
  colorRules?: ColorRule[];
  /** Conditional cell background by rule (independent of text color). */
  backgroundRules?: ColorRule[];
  /** Visual background mode (data-bar / color-scale); owns the cell background. */
  conditionalFormat?: ConditionalFormat;
}

// ─── Shared control sizing ────────────────────────────────────────────────────
const H = 28;
const FS = 12;
const PAD = '0 8px';

const numStyle: React.CSSProperties = { width: '100%' };
const numInput: React.CSSProperties = { height: H, fontSize: FS, padding: PAD };
const txtStyle: React.CSSProperties = { width: '100%', height: H, fontSize: FS, padding: PAD };
const dropStyle: React.CSSProperties = { width: '100%', height: H, fontSize: FS };
const dropPt = { input: { style: { height: H - 2, padding: PAD, fontSize: FS, lineHeight: `${H - 2}px`, display: 'flex', alignItems: 'center' } } };
const labelStyle: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 4,
  fontSize: 11, color: 'var(--color-text-secondary)', fontWeight: 500,
};

// The Style tab is text styling (font/weight/color/alignment presets), so it is
// only shown for text-bearing elements. Other types (table, chart, image, qr,
// barcode) style themselves through their Element tab; shapes use the
// dedicated shape inspector.
const STYLE_TAB_TYPES = new Set<CanvasElement['type']>(['text', 'number', 'page-number', 'signature']);

// ─── Image source field ───────────────────────────────────────────────────────

const IMAGE_MAX_BYTES = 2 * 1024 * 1024; // 2 MB — embedded inline as a data URL

// Image source: a URL field PLUS a "pick from PC" button. The picked file is read
// as a base64 data URL stored directly in props.src, so it renders the same in the
// canvas, the live preview and the generated PDF (both engines accept data URLs) —
// no upload backend needed. Capped to keep the canvas JSON from bloating.
function ImageSourceField({
  src,
  onChange,
  t,
}: {
  src: string;
  onChange: (src: string) => void;
  t: ReturnType<typeof useTranslations>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-picking the same file
    if (!file) return;
    if (!file.type.startsWith('image/')) { setErr(t('imageInvalidType')); return; }
    if (file.size > IMAGE_MAX_BYTES) { setErr(t('imageTooLarge')); return; }
    setErr(null);
    const reader = new FileReader();
    reader.onload = () => onChange(String(reader.result ?? ''));
    reader.onerror = () => setErr(t('imageReadError'));
    reader.readAsDataURL(file);
  }

  const isData = src.startsWith('data:');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <InputText
          value={isData ? '' : src}
          onChange={(e) => onChange(e.target.value)}
          placeholder={isData ? t('imageFromFile') : 'https://...'}
          disabled={isData}
          style={{ ...txtStyle, flex: 1 }}
        />
        <Button
          type="button"
          icon="pi pi-upload"
          size="small"
          outlined
          tooltip={t('imageUpload')}
          tooltipOptions={{ position: 'top' }}
          onClick={() => fileRef.current?.click()}
          style={{ width: H, height: H, flexShrink: 0, padding: 0 }}
        />
      </div>
      <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={pick} />
      {err && <span style={{ fontSize: 10, color: 'var(--color-danger)' }}>{err}</span>}
      {src && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" style={{ maxHeight: 44, maxWidth: '70%', objectFit: 'contain', border: '1px solid var(--color-border)', borderRadius: 4, background: '#fff' }} />
          <button
            type="button"
            onClick={() => { onChange(''); setErr(null); }}
            style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-secondary)', fontSize: 11 }}
          >
            <i className="pi pi-times" style={{ fontSize: 10, marginRight: 3 }} />{t('imageClear')}
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Datasource helpers ───────────────────────────────────────────────────────

function dsLabel(ds: Datasource): string {
  return ds.name ?? ds.queryKey ?? ds.model ?? ds.url ?? ds.id;
}

function dsTypeLabel(type: Datasource['type'], t: T): string {
  const MAP: Record<string, string> = {
    'prisma-query': t('dsTypePrismaQuery'),
    'internal': t('dsTypeInternal'),
    'rest-api': t('dsTypeRestApi'),
    'graphql': t('dsTypeGraphql'),
    'static': t('dsTypeStatic'),
  };
  return MAP[type] ?? type;
}

function dsOptions(datasources?: Datasource[], t?: T) {
  return [
    { label: t ? t('noneOption') : '', value: null },
    ...(datasources ?? []).map((ds) => ({ label: dsLabel(ds), value: ds.id })),
  ];
}

// Resolve datasourceId — handles '__ds__' AI placeholder → first real datasource
function resolveDs(datasourceId: string | undefined, datasources?: Datasource[]): Datasource | undefined {
  if (!datasourceId) return undefined;
  return datasources?.find((d) => d.id === datasourceId)
    ?? (datasourceId === '__ds__' ? datasources?.[0] : undefined);
}

// Field metadata for the column-field dropdown: show the human label (e.g.
// "utilidad") instead of the raw key (`_calc_…`), and surface a calculated
// column's expression so it isn't an empty/confusing field in the editor.
interface FieldMeta { key: string; label: string; expression?: string }
function getFieldMeta(ds: Datasource): FieldMeta[] {
  if (ds.columns && ds.columns.length > 0) {
    return ds.columns.map((c) => ({ key: c.key, label: c.label || c.key, ...(c.expression ? { expression: c.expression } : {}) }));
  }
  return getFields(ds).map((f) => ({ key: f, label: f }));
}

// Get field names from any datasource type
function getFields(ds: Datasource): string[] {
  if (ds.columns && ds.columns.length > 0) return ds.columns.map((c) => c.key);
  if (ds.fields && ds.fields.length > 0) return ds.fields;
  if (ds.select && ds.select.length > 0) return ds.select;
  if (ds.type === 'static' && Array.isArray(ds.data) && ds.data.length > 0) {
    const first = ds.data[0];
    if (typeof first === 'object' && first !== null) return Object.keys(first as Record<string, unknown>);
  }
  if (Array.isArray(ds.sampleData) && ds.sampleData.length > 0) {
    const first = ds.sampleData[0];
    if (typeof first === 'object' && first !== null) return Object.keys(first as Record<string, unknown>);
  }
  return [];
}

// Readonly datasource badge — shown when only 1 datasource (no selection needed)
function DsBadge({ ds, t }: { ds: Datasource; t: T }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 8px', background: '#ede9fe', borderRadius: 6, fontSize: 11 }}>
      <i className="pi pi-database" style={{ fontSize: 10, color: '#6d28d9' }} />
      <span style={{ fontWeight: 600, color: '#4c1d95' }}>{dsTypeLabel(ds.type, t)}</span>
      <span style={{ color: '#7c3aed', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 140 }}>{dsLabel(ds)}</span>
    </div>
  );
}

// ─── Table column editor ──────────────────────────────────────────────────────

const FORMAT_OPTIONS = [
  { labelKey: 'formatText',     value: 'text' },
  { labelKey: 'formatNumber',   value: 'number' },
  { labelKey: 'formatDate',     value: 'date' },
  { labelKey: 'formatCurrency', value: 'currency' },
];

// Per-column conditional text color. Each rule pairs a color with a condition
// authored via the SAME 3-mode builder as Data/Formula (raw / guided / AI). At
// render time the first matching rule wins (resolveCellColor), with `{{value}}`
// bound to the cell value — e.g. 0 → yellow, <0 → red, >0 → green.
function ColorRulesEditor({
  rules,
  onChange,
  fields,
  dsAlias,
  t,
}: {
  rules: ColorRule[] | undefined;
  onChange: (rules: ColorRule[]) => void;
  fields: string[];
  dsAlias: string;
  t: T;
}) {
  const list = rules ?? [];
  const update = (i: number, patch: Partial<ColorRule>) =>
    onChange(list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const add = () => onChange([...list, { condition: '', color: '#16a34a', target: 'text' }]);
  const remove = (i: number) => onChange(list.filter((_, j) => j !== i));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 2 }}>
      <span style={{ fontSize: 11, color: 'var(--color-text-secondary)', fontWeight: 600 }}>{t('conditionalColor')}</span>
      {list.map((rule, i) => (
        <div key={i} style={{ border: '1px solid var(--color-border)', borderRadius: 6, padding: 6, display: 'flex', flexDirection: 'column', gap: 6, background: 'var(--color-surface, #fafafa)' }}>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <ColorField
              value={rule.color}
              swatchDefault="#000000"
              containerStyle={{ flex: 1, minWidth: 0 }}
              onCommit={(v) => update(i, { color: v ?? '' })}
            />
            <button
              type="button"
              onClick={() => remove(i)}
              title={t('deleteColorRule')}
              style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-danger)', padding: '0 2px', flexShrink: 0, lineHeight: 1 }}
            >
              <i className="pi pi-trash" style={{ fontSize: 10 }} />
            </button>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: 10, color: 'var(--color-text-secondary)', flexShrink: 0 }}>{t('applyTo')}</span>
            <Dropdown
              value={rule.target ?? 'text'}
              options={[
                { label: t('colorTargetText'), value: 'text' },
                { label: t('colorTargetBackground'), value: 'background' },
              ]}
              onChange={(e) => update(i, { target: e.value as 'text' | 'background' })}
              style={{ ...dropStyle, flex: 1 }}
              pt={dropPt}
            />
          </div>
          <ExpressionBuilder
            label={t('whenCondition')}
            value={rule.condition}
            onChange={(v) => update(i, { condition: v })}
            mode="condition"
            fields={fields}
            dsAlias={dsAlias}
            placeholder="{{value}} < 0"
            t={t}
          />
        </div>
      ))}
      <button
        type="button"
        onClick={add}
        style={{ width: '100%', border: '1px dashed var(--color-border)', borderRadius: 4, background: 'none', cursor: 'pointer', padding: '4px 0', fontSize: 11, color: 'var(--color-text-secondary)' }}
      >
        <i className="pi pi-plus" style={{ marginRight: 4, fontSize: 10 }} />
        {t('addColorRule')}
      </button>
    </div>
  );
}

function SortableColumnRow({
  col,
  expanded,
  fieldMeta,
  fields,
  dsAlias,
  onToggleExpand,
  onUpdate,
  onRemove,
  onEditCalc,
  t,
}: {
  col: TableColumn;
  expanded: boolean;
  fieldMeta: FieldMeta[];
  fields: string[];
  dsAlias: string;
  onToggleExpand: () => void;
  onUpdate: (patch: Partial<TableColumn>) => void;
  onRemove: () => void;
  onEditCalc?: () => void;
  t: T;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: col.id });
  // Dropdown shows the human label; a calculated field surfaces its expression.
  const fieldOptions = fieldMeta.map((f) => ({ label: f.label, value: f.key }));
  const datasourceExpression = fieldMeta.find((f) => f.key === col.field)?.expression;

  const rowStyle: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    border: '1px solid var(--color-border)',
    borderRadius: 4,
    marginBottom: 4,
    background: 'var(--color-bg)',
    position: 'relative',
    zIndex: isDragging ? 999 : undefined,
  };

  return (
    // attributes go on the root so screen readers know this is a sortable item
    <div ref={setNodeRef} {...attributes} style={rowStyle}>
      {/* Collapsed header row */}
      <div
        style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '3px 4px', cursor: 'pointer', userSelect: 'none' }}
        onClick={onToggleExpand}
      >
        {/* Checkbox visibility */}
        <input
          type="checkbox"
          checked={col.visible !== false}
          onChange={(e) => { e.stopPropagation(); onUpdate({ visible: e.target.checked }); }}
          onClick={(e) => e.stopPropagation()}
          style={{ cursor: 'pointer', flexShrink: 0, margin: 0 }}
          title={t('visibility')}
        />
        {/* Column label */}
        <span style={{ flex: 1, fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', opacity: col.visible === false ? 0.45 : 1 }}>
          {col.header || col.field || <span style={{ fontStyle: 'italic', color: 'var(--color-text-secondary)' }}>{t('unnamed')}</span>}
        </span>
        {/* Expand chevron */}
        <i className={`pi pi-chevron-${expanded ? 'up' : 'down'}`} style={{ fontSize: 9, color: 'var(--color-text-secondary)', flexShrink: 0 }} />
        {/* Drag handle — listeners only here, touchAction:none required for PointerSensor in scroll containers */}
        <span
          {...listeners}
          onClick={(e) => e.stopPropagation()}
          style={{ cursor: isDragging ? 'grabbing' : 'grab', color: 'var(--color-text-secondary)', padding: '0 4px', flexShrink: 0, lineHeight: 1, touchAction: 'none', display: 'flex', alignItems: 'center' }}
          title={t('dragToReorder')}
        >
          <i className="pi pi-bars" style={{ fontSize: 10 }} />
        </span>
        {/* Delete */}
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-danger)', padding: '0 2px', flexShrink: 0, lineHeight: 1 }}
          title={t('deleteColumn')}
        >
          <i className="pi pi-trash" style={{ fontSize: 10 }} />
        </button>
      </div>

      {/* Expanded detail */}
      {expanded && (
        <div style={{ padding: '6px 6px 8px', borderTop: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label style={labelStyle}>
            <span>{t('field')}</span>
            {fieldOptions.length > 0 ? (
              <Dropdown
                value={col.field || null}
                options={fieldOptions}
                onChange={(e) => onUpdate({ field: (e.value as string) ?? '' })}
                editable
                placeholder={t('fieldPlaceholder')}
                style={dropStyle}
                pt={dropPt}
              />
            ) : (
              <InputText
                value={col.field}
                onChange={(e) => onUpdate({ field: e.target.value })}
                placeholder={t('fieldPlaceholder')}
                style={txtStyle}
              />
            )}
          </label>
          <label style={labelStyle}>
            <span>{t('header')}</span>
            <InputText
              value={col.header}
              onChange={(e) => onUpdate({ header: e.target.value })}
              placeholder={t('columnNamePlaceholder')}
              style={txtStyle}
            />
          </label>
          <label style={labelStyle}>
            <span>{t('widthPt')}</span>
            <InputNumber
              value={col.width ?? null}
              onValueChange={(e) => onUpdate({ width: e.value ?? undefined })}
              style={numStyle}
              inputStyle={numInput}
              min={10}
              placeholder={t('autoPlaceholder')}
            />
          </label>
          <label style={labelStyle}>
            <span>{t('format')}</span>
            <Dropdown
              value={col.format ?? 'text'}
              options={FORMAT_OPTIONS.map((o) => ({ label: t(o.labelKey), value: o.value }))}
              onChange={(e) => onUpdate({ format: e.value as TableColumn['format'] })}
              style={dropStyle}
              pt={dropPt}
            />
          </label>
          {/* Calculated column: when an expression is set the cell value is computed
              per row from it (e.g. {{precio}} - {{costo}}) instead of read from `field`. */}
          {/* Calculated column: read-only formula + pencil to edit it in the
              full dialog (formula / assisted / AI), same as the wizard. */}
          {(datasourceExpression !== undefined || col.expression) && (
            <label style={labelStyle}>
              <span>{t('calcExpression')}</span>
              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                <InputText
                  value={col.expression ?? datasourceExpression ?? ''}
                  readOnly
                  placeholder={t('calcExpressionPlaceholder')}
                  style={{ ...txtStyle, fontFamily: 'monospace', flex: 1 }}
                />
                {onEditCalc && (
                  <button
                    type="button"
                    onClick={onEditCalc}
                    title={t('calcExpression')}
                    style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-primary)', padding: '0 2px', flexShrink: 0, lineHeight: 1 }}
                  >
                    <i className="pi pi-pencil" style={{ fontSize: 12 }} />
                  </button>
                )}
              </div>
            </label>
          )}
          <label style={labelStyle}>
            <span>{t('textColor')}</span>
            <ColorField value={col.color} swatchDefault="#000000" placeholder={t('inheritPlaceholder')} onCommit={(v) => onUpdate({ color: v })} />
          </label>
          <label style={labelStyle}>
            <span>{t('cellBackground')}</span>
            <ColorField value={col.backgroundColor} swatchDefault="#ffffff" placeholder={t('transparentPlaceholder')} onCommit={(v) => onUpdate({ backgroundColor: v })} />
          </label>
          {/* Conditional text color — rules authored like the Data/Formula builder
              (raw / guided / AI). First matching rule wins; else the static color. */}
          <ColorRulesEditor
            rules={col.colorRules}
            onChange={(rules) => onUpdate({ colorRules: rules.length ? rules : undefined })}
            fields={fields}
            dsAlias={dsAlias}
            t={t}
          />
        </div>
      )}
    </div>
  );
}

function TableColumnEditor({
  columns,
  fieldMeta,
  fields,
  dsAlias,
  onChange,
  onEditCalc,
  t,
}: {
  columns: TableColumn[];
  fieldMeta: FieldMeta[];
  fields: string[];
  dsAlias: string;
  onChange: (cols: TableColumn[]) => void;
  onEditCalc?: (field: string) => void;
  t: T;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
  );

  // Self-heal: older templates / gallery presets could carry columns without a
  // unique `id`. The editor keys/edits/reorders by `id`, so a missing one makes
  // editing one column affect all. Backfill ids once when detected.
  useEffect(() => {
    if (columns.some((c) => !c.id)) {
      onChange(columns.map((c) => (c.id ? c : { ...c, id: crypto.randomUUID() })));
    }
  }, [columns, onChange]);

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = columns.findIndex((c) => c.id === active.id);
      const newIndex = columns.findIndex((c) => c.id === over.id);
      onChange(arrayMove(columns, oldIndex, newIndex));
    }
  }

  function addColumn() {
    const newId = crypto.randomUUID();
    onChange([...columns, { id: newId, field: '', header: '', format: 'text', visible: true }]);
    setExpandedId(newId);
  }
  function removeColumn(id: string) {
    onChange(columns.filter((c) => c.id !== id));
    if (expandedId === id) setExpandedId(null);
  }
  function updateColumn(id: string, patch: Partial<TableColumn>) {
    onChange(columns.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  return (
    <div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={columns.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          {columns.map((col) => (
            <SortableColumnRow
              key={col.id}
              col={col}
              expanded={expandedId === col.id}
              fieldMeta={fieldMeta}
              fields={fields}
              dsAlias={dsAlias}
              onToggleExpand={() => setExpandedId(expandedId === col.id ? null : col.id)}
              onUpdate={(patch) => updateColumn(col.id, patch)}
              onRemove={() => removeColumn(col.id)}
              onEditCalc={col.field ? () => onEditCalc?.(col.field) : undefined}
              t={t}
            />
          ))}
        </SortableContext>
      </DndContext>
      <button
        type="button"
        onClick={addColumn}
        style={{
          width: '100%',
          border: '1px dashed var(--color-border)',
          borderRadius: 4,
          background: 'none',
          cursor: 'pointer',
          padding: '5px 0',
          fontSize: 11,
          color: 'var(--color-text-secondary)',
        }}
      >
        <i className="pi pi-plus" style={{ marginRight: 4, fontSize: 10 }} />
        {t('addColumn')}
      </button>
    </div>
  );
}

// ─── Tabs ─────────────────────────────────────────────────────────────────────

function PositionTab({ el, pageId, dispatch, t }: { el: CanvasElement; pageId: string; dispatch: React.Dispatch<CanvasAction>; t: T }) {
  const [lockAspect, setLockAspect] = useState(false);
  const aspectRatio = el.w / (el.h || 1);

  function update(patch: Partial<CanvasElement>) {
    dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: el.id, patch });
  }

  function updateSize(field: 'w' | 'h', value: number) {
    if (lockAspect) {
      if (field === 'w') update({ w: value, h: Math.round(value / aspectRatio) });
      else update({ h: value, w: Math.round(value * aspectRatio) });
    } else {
      update({ [field]: value });
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
      <label style={labelStyle}>
        <span>X</span>
        <InputNumber value={el.x} onValueChange={(e) => update({ x: e.value ?? 0 })}  style={numStyle} inputStyle={numInput} min={0} />
      </label>
      <label style={labelStyle}>
        <span>Y</span>
        <InputNumber value={el.y} onValueChange={(e) => update({ y: e.value ?? 0 })}  style={numStyle} inputStyle={numInput} min={0} />
      </label>
      <label style={labelStyle}>
        <span>{t('width')}</span>
        <InputNumber value={el.w} onValueChange={(e) => updateSize('w', e.value ?? 16)}  style={numStyle} inputStyle={numInput} min={8} />
      </label>
      <label style={labelStyle}>
        <span>{t('height')}</span>
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <InputNumber value={el.h} onValueChange={(e) => updateSize('h', e.value ?? 16)}  style={{ flex: 1 }} inputStyle={numInput} min={8} />
          <button
            type="button"
            onClick={() => setLockAspect((v) => !v)}
            style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 2, color: lockAspect ? 'var(--color-primary)' : 'var(--color-text-secondary)', height: H, display: 'flex', alignItems: 'center' }}
            title={t('keepAspectRatio')}
          >
            <i className={`pi ${lockAspect ? 'pi-lock' : 'pi-lock-open'}`} style={{ fontSize: 12 }} />
          </button>
        </div>
      </label>
      <label style={labelStyle}>
        <span>{t('visibility')}</span>
        <ToggleButton
          checked={el.visible}
          onChange={(e) => update({ visible: e.value })}
          onLabel={t('visible')} offLabel={t('hidden')}
          pt={{ box: { style: { height: 22, fontSize: 11, padding: '0 10px', minWidth: 0 } } }}
          style={{ alignSelf: 'flex-start' }}
        />
      </label>
    </div>
  );
}

// ─── Shape inspector ──────────────────────────────────────────────────────────
// Shapes get a dedicated inspector (no Position/Style/Data/Element tabs): only
// the controls a shape uses — kind, geometry, fill and border.
function ShapeInspector({ el, pageId, dispatch, t }: { el: CanvasElement; pageId: string; dispatch: React.Dispatch<CanvasAction>; t: T }) {
  function update(patch: Partial<CanvasElement>) {
    dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: el.id, patch });
  }
  function updateStyle(patch: Partial<NonNullable<CanvasElement['style']>>) {
    update({ style: { ...el.style, ...patch } });
  }
  const shape = String((el.props as { shape?: unknown }).shape ?? 'rectangle');
  const rotation = Number((el.props as { rotation?: unknown }).rotation ?? 0) || 0;
  const st = el.style ?? {};
  const isLine = shape === 'line';
  const kindOptions = [
    { label: t('shapeRectangle'), value: 'rectangle' },
    { label: t('shapeEllipse'), value: 'ellipse' },
    { label: t('shapeTriangle'), value: 'triangle' },
    { label: t('shapeLine'), value: 'line' },
    { label: t('shapeBand'), value: 'band' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
      <label style={labelStyle}>
        <span>{t('shapeKind')}</span>
        <Dropdown value={shape} options={kindOptions} onChange={(e) => update({ props: { ...el.props, shape: e.value } })} style={dropStyle} pt={dropPt} />
      </label>

      <div style={{ display: 'flex', gap: 8 }}>
        <label style={{ ...labelStyle, flex: 1 }}><span>X</span><InputNumber value={el.x} onValueChange={(e) => update({ x: e.value ?? 0 })} style={numStyle} inputStyle={numInput} /></label>
        <label style={{ ...labelStyle, flex: 1 }}><span>Y</span><InputNumber value={el.y} onValueChange={(e) => update({ y: e.value ?? 0 })} style={numStyle} inputStyle={numInput} /></label>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <label style={{ ...labelStyle, flex: 1 }}><span>{t('width')}</span><InputNumber value={el.w} onValueChange={(e) => update({ w: e.value ?? 8 })} style={numStyle} inputStyle={numInput} min={1} /></label>
        <label style={{ ...labelStyle, flex: 1 }}><span>{t('height')}</span><InputNumber value={el.h} onValueChange={(e) => update({ h: e.value ?? 8 })} style={numStyle} inputStyle={numInput} min={1} /></label>
      </div>

      {!isLine && (
        <label style={labelStyle}>
          <span>{t('fill')}</span>
          <ColorField value={st.backgroundColor} swatchDefault="#ffffff" placeholder={t('noFill')} onCommit={(v) => updateStyle({ backgroundColor: v })} />
        </label>
      )}

      <label style={labelStyle}>
        <span>{t('borderColor')}</span>
        <ColorField value={st.borderColor} swatchDefault="#111827" onCommit={(v) => updateStyle({ borderColor: v })} />
      </label>

      <label style={labelStyle}>
        <span>{t('borderWidth')}</span>
        <InputNumber value={st.borderWidth ?? (isLine ? 2 : 0)} onValueChange={(e) => updateStyle({ borderWidth: e.value ?? 0 })} style={numStyle} inputStyle={numInput} min={0} max={40} suffix=" px" />
      </label>

      <label style={labelStyle}>
        <span>{t('rotation')}</span>
        <InputNumber value={rotation} onValueChange={(e) => update({ props: { ...el.props, rotation: e.value ?? 0 } })} style={numStyle} inputStyle={numInput} suffix="°" />
      </label>

      {(shape === 'rectangle' || shape === 'band') && (
        <label style={labelStyle}>
          <span>{t('borderRadius')}</span>
          <InputNumber value={st.borderRadius ?? 0} onValueChange={(e) => updateStyle({ borderRadius: e.value ?? 0 })} style={numStyle} inputStyle={numInput} min={0} max={300} suffix=" px" />
        </label>
      )}

      <label style={labelStyle}>
        <span>{t('visibility')}</span>
        <ToggleButton checked={el.visible} onChange={(e) => update({ visible: e.value })} onLabel={t('visible')} offLabel={t('hidden')} pt={{ box: { style: { height: 22, fontSize: 11, padding: '0 10px', minWidth: 0 } } }} style={{ alignSelf: 'flex-start' }} />
      </label>
    </div>
  );
}

// ─── Style presets ────────────────────────────────────────────────────────────

interface StylePreset {
  id: string;
  nameKey: string;
  preview: string;
  style: {
    fontSize?: number;
    fontWeight?: 'normal' | 'bold';
    fontStyle?: 'normal' | 'italic';
    color?: string;
    backgroundColor?: string;
    textAlign?: 'left' | 'center' | 'right' | 'justify';
  };
}

const STYLE_PRESETS: StylePreset[] = [
  { id: 'h1',        nameKey: 'presetH1',        preview: 'T1',
    style: { fontSize: 22, fontWeight: 'bold',   color: '#0f172a', textAlign: 'left' } },
  { id: 'h2',        nameKey: 'presetH2',        preview: 'T2',
    style: { fontSize: 16, fontWeight: 'bold',   color: '#1e40af', textAlign: 'left' } },
  { id: 'h3',        nameKey: 'presetH3',        preview: 'T3',
    style: { fontSize: 13, fontWeight: 'bold',   color: '#374151', textAlign: 'left' } },
  { id: 'body',      nameKey: 'presetBody',      preview: 'Aa',
    style: { fontSize: 11, fontWeight: 'normal', color: '#374151', textAlign: 'left' } },
  { id: 'label',     nameKey: 'presetLabel',     preview: 'lb',
    style: { fontSize: 10, fontWeight: 'bold',   color: '#6b7280', textAlign: 'left' } },
  { id: 'quote',     nameKey: 'presetQuote',     preview: '«»',
    style: { fontSize: 11, fontWeight: 'normal', fontStyle: 'italic', color: '#64748b', textAlign: 'left' } },
  { id: 'amount',    nameKey: 'presetAmount',    preview: '$0',
    style: { fontSize: 14, fontWeight: 'bold',   color: '#059669', textAlign: 'right' } },
  { id: 'highlight', nameKey: 'presetHighlight', preview: '★',
    style: { fontSize: 12, fontWeight: 'bold',   color: '#ffffff', backgroundColor: '#2563eb', textAlign: 'center' } },
  { id: 'total',     nameKey: 'presetTotal',     preview: '∑',
    style: { fontSize: 13, fontWeight: 'bold',   color: '#0f172a', backgroundColor: '#f1f5f9', textAlign: 'right' } },
  { id: 'caption',   nameKey: 'presetCaption',   preview: '…',
    style: { fontSize: 9,  fontWeight: 'normal', fontStyle: 'italic', color: '#9ca3af', textAlign: 'center' } },
];

function PresetChip({ preset, onApply, t }: { preset: StylePreset; onApply: (p: StylePreset) => void; t: T }) {
  const [hovered, setHovered] = useState(false);
  const previewFontSize = Math.min(preset.style.fontSize ?? 11, 14);
  const name = t(preset.nameKey);
  return (
    <button
      type="button"
      title={name}
      onClick={() => onApply(preset)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'stretch',
        background: hovered ? 'color-mix(in srgb, var(--color-primary) 14%, var(--color-surface, #fff))' : 'var(--color-surface, #fff)',
        border: `1px solid ${hovered ? '#93c5fd' : 'var(--color-border, #e5e7eb)'}`,
        borderRadius: 7,
        padding: '6px 6px 4px',
        cursor: 'pointer',
        boxShadow: hovered ? '0 2px 8px rgba(37,99,235,0.10)' : 'none',
        transition: 'all 0.12s ease',
        gap: 4,
        overflow: 'hidden',
        minWidth: 0,
      }}
    >
      {/* Style preview */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent:
          preset.style.textAlign === 'right' ? 'flex-end' :
          preset.style.textAlign === 'center' ? 'center' : 'flex-start',
        background: preset.style.backgroundColor ?? 'transparent',
        borderRadius: preset.style.backgroundColor ? 4 : 0,
        padding: preset.style.backgroundColor ? '1px 4px' : 0,
        minHeight: 22,
        overflow: 'hidden',
      }}>
        <span style={{
          fontSize: previewFontSize,
          fontWeight: preset.style.fontWeight ?? 'normal',
          fontStyle: preset.style.fontStyle ?? 'normal',
          color: preset.style.color ?? '#111827',
          lineHeight: 1.2,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}>
          {preset.preview}
        </span>
      </div>
      {/* Label */}
      <span style={{
        fontSize: 9, fontWeight: 500,
        color: hovered ? 'var(--color-primary, #2563eb)' : 'var(--color-faint, #9ca3af)',
        textAlign: 'center', letterSpacing: '0.02em',
        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        transition: 'color 0.12s',
      }}>
        {name}
      </span>
    </button>
  );
}

// Color input that does NOT dispatch on every drag frame. A native
// <input type="color"> fires onChange continuously while the user drags inside
// the picker; committing each frame re-rendered the whole canvas and flooded the
// undo history, which lagged the design. Local state drives the live swatch/hex;
// the store is updated only once the drag settles (debounced) or focus leaves
// (onBlur) — one canvas re-render, one history entry.
function ColorField({ value, swatchDefault, placeholder, onCommit, containerStyle }: {
  value: string | undefined;
  swatchDefault: string;
  placeholder?: string;
  onCommit: (v: string | undefined) => void;
  containerStyle?: React.CSSProperties;
}) {
  const [local, setLocal] = useState(value ?? '');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Re-sync when the selection or the value changes from outside (e.g. a preset).
  useEffect(() => { setLocal(value ?? ''); }, [value]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  function commit(v: string) {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (v !== (value ?? '')) onCommit(v || undefined);
  }
  function scheduleCommit(v: string) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => commit(v), 150);
  }

  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', ...containerStyle }}>
      <input
        type="color"
        value={local || swatchDefault}
        onChange={(e) => { setLocal(e.target.value); scheduleCommit(e.target.value); }}
        onBlur={(e) => commit(e.target.value)}
        style={{ width: H, height: H, padding: 2, border: '1px solid var(--color-border)', borderRadius: 4, cursor: 'pointer', flexShrink: 0 }}
      />
      <InputText
        value={local}
        onChange={(e) => setLocal(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        placeholder={placeholder}
        style={{ ...txtStyle, fontFamily: 'monospace' }}
      />
    </div>
  );
}

function StyleTab({ el, pageId, dispatch, datasources, t }: { el: CanvasElement; pageId: string; dispatch: React.Dispatch<CanvasAction>; datasources?: Datasource[]; t: T }) {
  const s = el.style ?? {};

  function updateStyle(patch: Partial<typeof s>) {
    dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: el.id, patch: { style: { ...s, ...patch } } });
  }

  function applyPreset(preset: StylePreset) {
    // A preset fully defines the typographic look of an element, so the keys it does
    // NOT set must be cleared (not shallow-merged). Otherwise switching e.g. from
    // "highlight" (which sets backgroundColor) to a heading preset (which doesn't)
    // would leave the old background behind instead of resetting to transparent.
    const ps = preset.style;
    const next = {
      ...s,
      fontSize: ps.fontSize,
      fontWeight: ps.fontWeight,
      fontStyle: ps.fontStyle,
      color: ps.color,
      backgroundColor: ps.backgroundColor,
      textAlign: ps.textAlign,
    };
    dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: el.id, patch: { style: next } });
  }

  // Conditional text color for text elements — same authoring (raw/guided/AI) and
  // evaluation as table columns. `{{value}}` binds to the element's value.
  const colorRules = (el.props['colorRules'] as ColorRule[] | undefined);
  const condDs = resolveDs(el.props['datasourceId'] as string | undefined, datasources) ?? datasources?.[0];
  const condFields = ['value', ...(condDs ? getFields(condDs) : [])];
  function updateColorRules(rules: ColorRule[]) {
    dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: el.id, patch: { props: { ...el.props, colorRules: rules.length ? rules : undefined } } });
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>

      {/* Preset strip */}
      <div>
        <div style={{
          display: 'flex', alignItems: 'center', marginBottom: 7,
          paddingBottom: 7, borderBottom: '1px solid var(--color-border)',
        }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-secondary)', letterSpacing: '0.07em', textTransform: 'uppercase' }}>
            {t('presets')}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 5 }}>
          {STYLE_PRESETS.map((p) => <PresetChip key={p.id} preset={p} onApply={applyPreset} t={t} />)}
        </div>
      </div>

      {/* Divider */}
      <div style={{ height: 1, background: 'var(--color-border)' }} />
      <label style={labelStyle}>
        <span>{t('fontSize')}</span>
        <InputNumber value={s.fontSize ?? 12} onValueChange={(e) => updateStyle({ fontSize: e.value ?? 12 })} suffix=" px" style={numStyle} inputStyle={numInput} min={6} max={200} />
      </label>
      <label style={labelStyle}>
        <span>{t('fontWeight')}</span>
        <Dropdown
          value={s.fontWeight ?? 'normal'}
          options={[{ label: t('fontWeightNormal'), value: 'normal' }, { label: t('fontWeightBold'), value: 'bold' }]}
          onChange={(e) => updateStyle({ fontWeight: e.value as 'normal' | 'bold' })}
          style={dropStyle} pt={dropPt}
        />
      </label>
      <label style={labelStyle}>
        <span>{t('fontStyle')}</span>
        <ToggleButton
          checked={s.fontStyle === 'italic'}
          onChange={(e) => updateStyle({ fontStyle: e.value ? 'italic' : 'normal' })}
          onLabel={t('italic')} offLabel={t('normal')}
          pt={{ box: { style: { height: 22, fontSize: 11, padding: '0 10px', minWidth: 0, fontStyle: s.fontStyle === 'italic' ? 'italic' : 'normal' } } }}
          style={{ alignSelf: 'flex-start' }}
        />
      </label>
      <label style={labelStyle}>
        <span>{t('alignment')}</span>
        <Dropdown
          value={s.textAlign ?? 'left'}
          options={[
            { label: t('alignLeft'),    value: 'left' },
            { label: t('alignCenter'),  value: 'center' },
            { label: t('alignRight'),   value: 'right' },
            { label: t('alignJustify'), value: 'justify' },
          ]}
          onChange={(e) => updateStyle({ textAlign: e.value as 'left' | 'center' | 'right' | 'justify' })}
          style={dropStyle} pt={dropPt}
        />
      </label>
      <label style={labelStyle}>
        <span>{t('textColor')}</span>
        <ColorField value={s.color} swatchDefault="#000000" onCommit={(v) => updateStyle({ color: v })} />
      </label>
      <label style={labelStyle}>
        <span>{t('backgroundColor')}</span>
        <ColorField value={s.backgroundColor} swatchDefault="#ffffff" placeholder={t('transparentPlaceholder')} onCommit={(v) => updateStyle({ backgroundColor: v })} />
      </label>
      <label style={labelStyle}>
        <span>{t('borderWidth')}</span>
        <InputNumber value={s.borderWidth ?? 0} onValueChange={(e) => updateStyle({ borderWidth: e.value ?? 0 })} suffix=" px" style={numStyle} inputStyle={numInput} min={0} max={20} />
      </label>
      <label style={labelStyle}>
        <span>{t('borderRadius')}</span>
        <InputNumber value={s.borderRadius ?? 0} onValueChange={(e) => updateStyle({ borderRadius: e.value ?? 0 })} suffix=" px" style={numStyle} inputStyle={numInput} min={0} />
      </label>

      {/* Conditional color (text + number elements) — first matching rule overrides
          the static color above; each rule targets the text or the background.
          `{{value}}` = the element's value. */}
      {(el.type === 'text' || el.type === 'number') && (
        <>
          <div style={{ height: 1, background: 'var(--color-border)' }} />
          <ColorRulesEditor
            rules={colorRules}
            onChange={updateColorRules}
            fields={condFields}
            dsAlias={condDs?.name ?? 'data'}
            t={t}
          />
        </>
      )}
    </div>
  );
}

// ─── Expression Builder ───────────────────────────────────────────────────────

const FORMULA_FNS = [
  { labelKey: 'fnSum',   value: 'SUM',   needsField: true  },
  { labelKey: 'fnCount', value: 'COUNT', needsField: false },
  { labelKey: 'fnAvg',   value: 'AVG',   needsField: true  },
  { labelKey: 'fnMax',   value: 'MAX',   needsField: true  },
  { labelKey: 'fnMin',   value: 'MIN',   needsField: true  },
  { labelKey: 'fnFirst', value: 'FIRST', needsField: true  },
  { labelKey: 'fnLast',  value: 'LAST',  needsField: true  },
];

const COND_OPS = [
  { labelKey: 'opEq',  value: '===' },
  { labelKey: 'opNeq', value: '!==' },
  { labelKey: 'opGt',  value: '>'   },
  { labelKey: 'opLt',  value: '<'   },
  { labelKey: 'opGte', value: '>='  },
  { labelKey: 'opLte', value: '<='  },
];

const SPECIAL_FIELDS = ['page', 'totalPages', 'currentDate', 'reportHash', 'verifyUrl'];

type ExprMode = 'raw' | 'assisted' | 'ai';

function ExpressionBuilder({
  label,
  value,
  onChange,
  mode: exprType,
  fields,
  dsAlias,
  placeholder,
  hint,
  t,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  mode: 'formula' | 'condition';
  fields: string[];
  dsAlias: string;
  placeholder: string;
  hint?: string;
  t: T;
}) {
  const [activeMode, setActiveMode] = useState<ExprMode>('raw');
  // Assisted — formula
  const [fnValue,    setFnValue]    = useState(FORMULA_FNS[0]!.value);
  const [fnField,    setFnField]    = useState(fields[0] ?? '');
  // Assisted — condition
  const [condField,  setCondField]  = useState(fields[0] ?? `{{${fields[0] ?? 'campo'}}}`);
  const [condOp,     setCondOp]     = useState('===');
  const [condVal,    setCondVal]    = useState('true');
  // AI
  const [aiPrompt,   setAiPrompt]   = useState('');
  const [aiLoading,  setAiLoading]  = useState(false);
  const [aiError,    setAiError]    = useState<string | null>(null);
  const [aiHint,     setAiHint]     = useState<string | null>(null);
  // The AI's generated expression, held PENDING until the user explicitly accepts
  // it. Generating no longer auto-applies to the element — the reviewer couldn't
  // tell whether a formula had been produced, so generate and apply are now
  // distinct steps (Aceptar / Descartar).
  const [aiResult,   setAiResult]   = useState<string | null>(null);

  const allFields = [...new Set([...fields, ...SPECIAL_FIELDS])];
  const fieldOpts = allFields.map((f) => ({ label: f, value: f }));

  function buildFormula() {
    const fn = FORMULA_FNS.find((f) => f.value === fnValue);
    if (!fn) return;
    const expr = fn.needsField && fnField ? `${fn.value}(${dsAlias}.${fnField})` : `${fn.value}(${dsAlias})`;
    onChange(expr);
  }

  function buildCondition() {
    const lhs = condField.startsWith('{{') ? condField : `{{${condField}}}`;
    const rhs = condVal.trim() === '' ? '""' : (isNaN(Number(condVal)) && condVal !== 'true' && condVal !== 'false' ? `"${condVal}"` : condVal);
    onChange(`${lhs} ${condOp} ${rhs}`);
  }

  async function generateAI() {
    if (!aiPrompt.trim()) return;
    setAiLoading(true); setAiError(null); setAiHint(null);
    try {
      const res = await fetch('/api/reports/designer/ai-expression', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: exprType, prompt: aiPrompt, fields, dsAlias }),
      });
      const data = await res.json() as { expression?: string; explanation?: string; error?: { details?: unknown } };
      if (!res.ok) {
        const d = data.error?.details;
        throw new Error(typeof d === 'string' ? d : `Error ${res.status}`);
      }
      // Hold the result pending — the user accepts or discards it explicitly below.
      if (data.expression) { setAiResult(data.expression); setAiHint(data.explanation ?? null); }
    } catch (e) { setAiError(e instanceof Error ? e.message : String(e)); }
    finally { setAiLoading(false); }
  }

  function acceptAi() {
    if (aiResult) onChange(aiResult);
    setAiResult(null);
    // Switch to the raw editor so the applied expression is visible and editable —
    // unambiguous confirmation that it was accepted.
    setActiveMode('raw');
  }

  function discardAi() {
    setAiResult(null);
    setAiHint(null);
  }

  const TAB_W = 28;
  const TAB_H = 22;

  const tabs: { key: ExprMode; icon: string; title: string }[] = [
    { key: 'raw',      icon: 'pi-code',     title: t('exprRaw') },
    { key: 'assisted', icon: 'pi-sliders-h',title: t('exprAssisted') },
    { key: 'ai',       icon: 'pi-sparkles', title: t('exprAi') },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
      {/* Header row: label + mode tabs */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
        <span style={{ fontSize: 11, color: 'var(--color-text-secondary)', fontWeight: 500 }}>{label}</span>
        <div style={{ display: 'flex', background: '#f1f5f9', borderRadius: 6, padding: 2, gap: 2 }}>
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              title={t.title}
              onClick={() => setActiveMode(t.key)}
              style={{
                width: TAB_W, height: TAB_H,
                border: 'none', borderRadius: 4, cursor: 'pointer',
                background: activeMode === t.key ? '#fff' : 'transparent',
                boxShadow: activeMode === t.key ? '0 1px 3px rgba(0,0,0,0.10)' : 'none',
                color: activeMode === t.key
                  ? (t.key === 'ai' ? '#7c3aed' : '#2563eb')
                  : '#94a3b8',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'all 0.12s',
              }}
            >
              <i className={`pi ${t.icon}`} style={{ fontSize: 10 }} />
            </button>
          ))}
        </div>
      </div>

      {/* Raw mode — monospace input */}
      {activeMode === 'raw' && (
        <InputText
          value={value}
          onChange={(e) => onChange(e.target.value || '')}
          placeholder={placeholder}
          style={{ ...txtStyle, fontFamily: 'monospace', fontSize: 11 }}
        />
      )}

      {/* Assisted mode */}
      {activeMode === 'assisted' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 10px', background: '#f8faff', borderRadius: 7, border: '1px solid #dbeafe' }}>
          {exprType === 'formula' ? (
            <>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <Dropdown
                  value={fnValue}
                  options={FORMULA_FNS.map((f) => ({ label: t(f.labelKey), value: f.value }))}
                  onChange={(e) => setFnValue(e.value as string)}
                  style={{ flex: '0 0 130px', height: H, fontSize: 11 }}
                  pt={{ input: { style: { height: H - 2, padding: '0 6px', fontSize: 11, display: 'flex', alignItems: 'center', lineHeight: `${H - 2}px` } } }}
                />
                {FORMULA_FNS.find((f) => f.value === fnValue)?.needsField && (
                  <Dropdown
                    value={fnField}
                    options={fields.map((f) => ({ label: f, value: f }))}
                    onChange={(e) => setFnField(e.value as string)}
                    editable
                    placeholder={t('fieldPlaceholder')}
                    style={{ flex: 1, height: H, fontSize: 11 }}
                    pt={{ input: { style: { height: H - 2, padding: '0 6px', fontSize: 11, display: 'flex', alignItems: 'center', lineHeight: `${H - 2}px` } } }}
                  />
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <code style={{ fontSize: 10, color: '#6366f1', background: '#eef2ff', padding: '2px 6px', borderRadius: 4 }}>
                  {FORMULA_FNS.find((f) => f.value === fnValue)?.needsField && fnField
                    ? `${fnValue}(${dsAlias}.${fnField})`
                    : `${fnValue}(${dsAlias})`}
                </code>
                <button type="button" onClick={buildFormula} style={{ fontSize: 11, color: '#2563eb', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, padding: '2px 6px' }}>
                  {t('apply')}
                </button>
              </div>
            </>
          ) : (
            <>
              <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap' }}>
                <Dropdown
                  value={condField}
                  options={[...fields.map((f) => ({ label: `{{${f}}}`, value: f })), ...SPECIAL_FIELDS.map((f) => ({ label: f, value: f }))]}
                  onChange={(e) => setCondField(e.value as string)}
                  editable
                  placeholder={t('fieldPlaceholder')}
                  style={{ flex: '1 1 80px', minWidth: 70, height: H, fontSize: 11 }}
                  pt={{ input: { style: { height: H - 2, padding: '0 6px', fontSize: 11, display: 'flex', alignItems: 'center', lineHeight: `${H - 2}px` } } }}
                />
                <Dropdown
                  value={condOp}
                  options={COND_OPS.map((o) => ({ label: t(o.labelKey), value: o.value }))}
                  onChange={(e) => setCondOp(e.value as string)}
                  style={{ flex: '0 0 100px', height: H, fontSize: 11 }}
                  pt={{ input: { style: { height: H - 2, padding: '0 6px', fontSize: 11, display: 'flex', alignItems: 'center', lineHeight: `${H - 2}px` } } }}
                />
                <InputText
                  value={condVal}
                  onChange={(e) => setCondVal(e.target.value)}
                  placeholder={t('valuePlaceholder')}
                  style={{ flex: '1 1 55px', minWidth: 50, height: H, fontSize: 11, padding: '0 6px' }}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <code style={{ fontSize: 10, color: '#6366f1', background: '#eef2ff', padding: '2px 6px', borderRadius: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 120 }}>
                  {`${condField.startsWith('{{') ? condField : `{{${condField}}}`} ${condOp} ${condVal}`}
                </code>
                <button type="button" onClick={buildCondition} style={{ fontSize: 11, color: '#2563eb', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, padding: '2px 6px' }}>
                  {t('apply')}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* AI mode */}
      {activeMode === 'ai' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 10px', background: '#faf5ff', borderRadius: 7, border: '1px solid #e9d5ff' }}>
          <textarea
            value={aiPrompt}
            onChange={(e) => { setAiPrompt(e.target.value); setAiResult(null); }}
            placeholder={exprType === 'formula' ? t('aiFormulaPlaceholder') : t('aiConditionPlaceholder')}
            rows={2}
            style={{
              width: '100%', fontSize: 11, lineHeight: 1.5, resize: 'none',
              border: '1px solid #e9d5ff', borderRadius: 5, padding: '5px 7px',
              outline: 'none', background: '#fff', boxSizing: 'border-box',
              fontFamily: 'inherit',
            }}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void generateAI(); }}
          />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            {aiHint && <span style={{ fontSize: 10, color: '#7c3aed', fontStyle: 'italic', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{aiHint}</span>}
            {aiError && <span style={{ fontSize: 10, color: '#dc2626', flex: 1 }}>{aiError}</span>}
            {!aiHint && !aiError && <span style={{ fontSize: 10, color: '#a78bfa' }}>{t('ctrlEnterToGenerate')}</span>}
            <button
              type="button"
              disabled={!aiPrompt.trim() || aiLoading}
              onClick={() => void generateAI()}
              style={{
                display: 'flex', alignItems: 'center', gap: 4,
                fontSize: 11, fontWeight: 600,
                color: '#fff', background: aiLoading ? '#a78bfa' : 'linear-gradient(135deg,#7c3aed,#6366f1)',
                border: 'none', borderRadius: 5, padding: '4px 10px', cursor: aiLoading ? 'default' : 'pointer',
                flexShrink: 0,
              }}
            >
              <i className={aiLoading ? 'pi pi-spin pi-spinner' : 'pi pi-sparkles'} style={{ fontSize: 10 }} />
              {aiLoading ? t('generating') : t('generate')}
            </button>
          </div>

          {/* Pending result — generating does NOT apply automatically; the user
              accepts or discards it here so it's clear an expression was produced. */}
          {aiResult && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '7px 8px', background: '#fff', borderRadius: 6, border: '1px solid #c4b5fd' }}>
              <span style={{ fontSize: 9, fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('aiGeneratedLabel')}</span>
              <code style={{ fontSize: 11, color: '#4c1d95', background: '#f5f3ff', padding: '3px 6px', borderRadius: 4, wordBreak: 'break-all', fontFamily: 'monospace' }}>{aiResult}</code>
              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                <button type="button" onClick={discardAi} style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', background: 'none', border: '1px solid var(--color-border)', borderRadius: 5, padding: '4px 10px', cursor: 'pointer' }}>
                  {t('aiDiscard')}
                </button>
                <button type="button" onClick={acceptAi} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: '#fff', background: 'linear-gradient(135deg,#7c3aed,#6366f1)', border: 'none', borderRadius: 5, padding: '4px 12px', cursor: 'pointer' }}>
                  <i className="pi pi-check" style={{ fontSize: 10 }} />
                  {t('aiAccept')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Current value preview when not in raw mode */}
      {activeMode !== 'raw' && value && (
        <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
          <code style={{ fontSize: 10, color: '#059669', background: '#f0fdf4', padding: '2px 6px', borderRadius: 4, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {value}
          </code>
          <button type="button" onClick={() => onChange('')} title={t('clear')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#9ca3af', padding: 2, fontSize: 10 }}>
            <i className="pi pi-times" />
          </button>
        </div>
      )}

      {hint && <span style={{ fontSize: 10, color: 'var(--color-warning, #92400e)', fontStyle: 'italic', marginTop: 2 }}>{hint}</span>}
    </div>
  );
}

// ─── Data Tab ─────────────────────────────────────────────────────────────────

function DataTab({
  el,
  pageId,
  dispatch,
  datasources,
  t,
}: {
  el: CanvasElement;
  pageId: string;
  dispatch: React.Dispatch<CanvasAction>;
  datasources?: Datasource[];
  t: T;
}) {
  function update(patch: Partial<CanvasElement>) {
    dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: el.id, patch });
  }
  function updateProps(patch: Record<string, unknown>) {
    dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: el.id, patch: { props: { ...el.props, ...patch } } });
  }

  // table/chart bind to an array via datasourceId (configured in "Elemento" tab) — no scalar binding
  const isArrayElement = el.type === 'table' || el.type === 'chart';
  const opts = dsOptions(datasources, t);
  const singleDs = (datasources?.length ?? 0) === 1 ? datasources![0] : undefined;

  // Fields available for binding from the selected datasource
  const selectedDsId = el.props['datasourceId'] as string | undefined;
  const selectedDs = resolveDs(selectedDsId, datasources);
  const bindingFields: string[] = (() => {
    if (!selectedDs) return singleDs ? getFields(singleDs) : [];
    return getFields(selectedDs);
  })();
  const bindingOptions = bindingFields.map((f) => ({ label: f, value: f }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
      {/* Datasource — badge when single DS, dropdown when multiple */}
      {!isArrayElement && (
        singleDs ? (
          <label style={labelStyle}>
            <span>{t('datasource')}</span>
            <DsBadge ds={singleDs} t={t} />
          </label>
        ) : opts.length > 1 ? (
          <label style={labelStyle}>
            <span>{t('datasource')}</span>
            <Dropdown
              value={(el.props['datasourceId'] as string | undefined) ?? null}
              options={opts}
              onChange={(e) => update({ props: { ...el.props, datasourceId: e.value }, binding: undefined })}
              style={dropStyle}
              pt={dropPt}
              placeholder={t('noneOption')}
            />
          </label>
        ) : null
      )}

      <Tooltip target="[data-pr-tooltip]" position="left" style={{ maxWidth: 280, fontSize: 11 }} pt={{ text: { style: { lineHeight: 1.6 } } }} />

      {/* Binding / formula — only for scalar elements */}
      {!isArrayElement && (
        <>
          <label style={labelStyle}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {t('fieldBinding')}
              <i
                className="pi pi-info-circle"
                data-pr-tooltip={t('fieldBindingTooltip')}
                data-pr-position="left"
                style={{ fontSize: 10, color: 'var(--color-text-secondary)', cursor: 'help' }}
              />
            </span>
            {bindingOptions.length > 0 ? (
              <Dropdown
                value={el.binding ?? null}
                options={bindingOptions}
                onChange={(e) => update({ binding: (e.value as string | null) ?? undefined })}
                editable
                placeholder={t('selectFieldPlaceholder')}
                style={dropStyle}
                pt={dropPt}
              />
            ) : (
              <InputText
                value={el.binding ?? ''}
                onChange={(e) => update({ binding: e.target.value || undefined })}
                placeholder="currentDate"
                style={txtStyle}
              />
            )}
          </label>
          <ExpressionBuilder
            label={t('formula')}
            value={el.formula ?? ''}
            onChange={(v) => update({ formula: v || undefined })}
            mode="formula"
            fields={bindingFields}
            dsAlias={resolveDs(el.props['datasourceId'] as string | undefined, datasources)?.name
              ?? resolveDs(el.props['datasourceId'] as string | undefined, datasources)?.queryKey
              ?? resolveDs(el.props['datasourceId'] as string | undefined, datasources)?.model
              ?? 'ds'}
            placeholder="SUM(ds.campo)"
            hint={t('formulaHint')}
            t={t}
          />
        </>
      )}

      {/* Conditional expression — applies to all element types */}
      <ExpressionBuilder
        label={isArrayElement ? t('visibilityConditionTable') : t('visibilityCondition')}
        value={el.conditionalExpr ?? ''}
        onChange={(v) => update({ conditionalExpr: v || undefined })}
        mode="condition"
        fields={bindingFields}
        dsAlias="ds"
        placeholder="{{activo}} === true"
        t={t}
      />
    </div>
  );
}

function ElementTab({
  el,
  pageId,
  dispatch,
  datasources,
  onUpdateDatasource,
  t,
}: {
  el: CanvasElement;
  pageId: string;
  dispatch: React.Dispatch<CanvasAction>;
  datasources?: Datasource[];
  onUpdateDatasource?: (ds: Datasource) => void;
  t: T;
}) {
  function updateProps(patch: Record<string, unknown>) {
    dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: el.id, patch: { props: { ...el.props, ...patch } } });
  }

  const opts = dsOptions(datasources, t);
  const hasDatasources = opts.length > 1;
  const singleDs = (datasources?.length ?? 0) === 1 ? datasources![0] : undefined;

  // Shared datasource for table / chart elements — resolves __ds__ placeholder
  const selectedDatasourceId = el.props['datasourceId'] as string | undefined;
  const selectedDs = resolveDs(selectedDatasourceId, datasources) ?? singleDs;

  // Local state for explicit response fields (REST/GraphQL/Static with empty JSON)
  const [restFieldsStr, setRestFieldsStr] = useState('');
  // The datasource calc-column being edited via the full CalcColumnDialog (by key).
  const [editCalcField, setEditCalcField] = useState<string | null>(null);
  useEffect(() => {
    const needsExplicit =
      selectedDs?.type === 'rest-api' ||
      selectedDs?.type === 'graphql' ||
      selectedDs?.type === 'static';
    if (needsExplicit) {
      setRestFieldsStr(selectedDs.fields?.join(', ') ?? '');
    } else {
      setRestFieldsStr('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDatasourceId]);

  const liveFields = restFieldsStr.split(',').map((s) => s.trim()).filter(Boolean);

  function handleRestFieldsChange(val: string) {
    setRestFieldsStr(val);
    if (!selectedDs || !onUpdateDatasource) return;
    const parsed = val.split(',').map((s) => s.trim()).filter(Boolean);
    onUpdateDatasource({ ...selectedDs, fields: parsed.length > 0 ? parsed : undefined });
  }

  switch (el.type) {
    case 'text':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
          <label style={labelStyle}>
            <span>{t('content')}</span>
            <InputTextarea
              // Read both keys (the AI copilot sometimes writes `text`); write the
              // canonical `content` and drop `text` so the canvas, this field and
              // the report stay in sync on one source of truth.
              value={String(el.props['content'] ?? el.props['text'] ?? '')}
              onChange={(e) => {
                const { text: _legacyText, ...rest } = el.props;
                dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: el.id, patch: { props: { ...rest, content: e.target.value } } });
              }}
              rows={3}
              autoResize
              style={{ ...txtStyle, height: 'auto', resize: 'vertical', lineHeight: 1.4 }}
            />
          </label>
          <label style={labelStyle}>
            <span>{t('placeholderLabel')}</span>
            <InputText value={String(el.props['placeholder'] ?? '')} onChange={(e) => updateProps({ placeholder: e.target.value })} style={txtStyle} />
            <span style={{ fontSize: 11, color: 'var(--color-text-secondary, #9ca3af)', lineHeight: 1.35, marginTop: 2 }}>
              {t('placeholderHint')}
            </span>
          </label>
        </div>
      );

    case 'image':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
          <label style={labelStyle}>
            <span>{t('imageUrl')}</span>
            <ImageSourceField
              src={String(el.props['src'] ?? '')}
              onChange={(v) => updateProps({ src: v })}
              t={t}
            />
          </label>
          <label style={labelStyle}>
            <span>{t('fit')}</span>
            <Dropdown
              value={el.props['fit'] ?? 'contain'}
              options={[
                { label: t('fitContain'), value: 'contain' },
                { label: t('fitCover'),   value: 'cover' },
                { label: t('fitFill'),    value: 'fill' },
                { label: t('fitNone'),    value: 'none' },
              ]}
              onChange={(e) => updateProps({ fit: e.value })}
              style={dropStyle} pt={dropPt}
            />
          </label>
        </div>
      );

    case 'pivot': {
      const dsMeta = selectedDs ? getFieldMeta(selectedDs) : liveFields.map((f) => ({ key: f, label: f }));
      const fieldOpts = dsMeta.map((m) => ({ label: m.label, value: m.key }));
      const pivotNeedsDs = !selectedDs && !singleDs;
      const aggOpts = (['sum', 'avg', 'count', 'min', 'max'] as const).map((a) => ({ label: t(`agg_${a}`), value: a }));
      const toggleBox = { box: { style: { height: 22, fontSize: 11, padding: '0 10px', minWidth: 0 } } } as const;
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
          {singleDs ? (
            <label style={labelStyle}><span>{t('datasource')}</span><DsBadge ds={singleDs} t={t} /></label>
          ) : hasDatasources ? (
            <label style={labelStyle}>
              <span>{t('datasource')}</span>
              <Dropdown
                value={(el.props['datasourceId'] as string | undefined) ?? null}
                options={opts}
                onChange={(e) => updateProps({ datasourceId: e.value as string })}
                style={dropStyle} pt={dropPt} placeholder={t('noneOption')}
              />
            </label>
          ) : null}
          {pivotNeedsDs && (
            <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', fontStyle: 'italic', padding: '2px 0' }}>
              {t('noDatasourceConfigured')}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, opacity: pivotNeedsDs ? 0.35 : 1, pointerEvents: pivotNeedsDs ? 'none' : 'auto' }}>
            <label style={labelStyle}>
              <span>{t('pivotRowField')}</span>
              <Dropdown value={(el.props['rowField'] as string | undefined) ?? null} options={fieldOpts} onChange={(e) => updateProps({ rowField: e.value })} style={dropStyle} pt={dropPt} placeholder={t('noneOption')} />
            </label>
            <label style={labelStyle}>
              <span>{t('pivotColField')}</span>
              <Dropdown value={(el.props['colField'] as string | undefined) ?? null} options={fieldOpts} onChange={(e) => updateProps({ colField: e.value })} style={dropStyle} pt={dropPt} placeholder={t('noneOption')} />
            </label>
            <label style={labelStyle}>
              <span>{t('pivotValueField')}</span>
              <Dropdown value={(el.props['valueField'] as string | undefined) ?? null} options={fieldOpts} onChange={(e) => updateProps({ valueField: e.value })} style={dropStyle} pt={dropPt} placeholder={t('noneOption')} />
            </label>
            <label style={labelStyle}>
              <span>{t('pivotAgg')}</span>
              <Dropdown value={(el.props['agg'] as string | undefined) ?? 'sum'} options={aggOpts} onChange={(e) => updateProps({ agg: e.value })} style={dropStyle} pt={dropPt} />
            </label>
            <label style={labelStyle}>
              <span>{t('pivotRowTotals')}</span>
              <ToggleButton checked={(el.props['rowTotals'] as boolean | undefined) ?? true} onChange={(e) => updateProps({ rowTotals: e.value })} onLabel={t('yes')} offLabel={t('no')} pt={toggleBox} style={{ alignSelf: 'flex-start' }} />
            </label>
            <label style={labelStyle}>
              <span>{t('pivotColTotals')}</span>
              <ToggleButton checked={(el.props['colTotals'] as boolean | undefined) ?? true} onChange={(e) => updateProps({ colTotals: e.value })} onLabel={t('yes')} offLabel={t('no')} pt={toggleBox} style={{ alignSelf: 'flex-start' }} />
            </label>
          </div>
        </div>
      );
    }

    case 'table': {
      const columns: TableColumn[] = Array.isArray(el.props['columns'])
        ? (el.props['columns'] as TableColumn[])
        : [];

      const dsMeta = selectedDs ? getFieldMeta(selectedDs) : liveFields.map((f) => ({ key: f, label: f }));
      const metaKeys = new Set(dsMeta.map((m) => m.key));
      // Include any custom columns the user added that aren't datasource fields.
      const fieldMeta: FieldMeta[] = [
        ...dsMeta,
        ...columns.map((c) => c.field).filter((f): f is string => Boolean(f) && !metaKeys.has(f)).map((f) => ({ key: f, label: f })),
      ];
      const tableNeedsDs = !selectedDs && !singleDs;

      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
          {/* Datasource — badge (single) or dropdown (multi) */}
          {singleDs ? (
            <label style={labelStyle}><span>{t('datasource')}</span><DsBadge ds={singleDs} t={t} /></label>
          ) : hasDatasources ? (
            <label style={labelStyle}>
              <span>{t('datasource')}</span>
              <Dropdown
                value={(el.props['datasourceId'] as string | undefined) ?? null}
                options={opts}
                onChange={(e) => updateProps({ datasourceId: e.value as string, columns: [] })}
                style={dropStyle} pt={dropPt} placeholder={t('noneOption')}
              />
            </label>
          ) : null}

          {tableNeedsDs && (
            <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', fontStyle: 'italic', padding: '2px 0' }}>
              {t('noDatasourceConfigured')}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, opacity: tableNeedsDs ? 0.35 : 1, pointerEvents: tableNeedsDs ? 'none' : 'auto' }}>
            {(selectedDs?.type === 'rest-api' || selectedDs?.type === 'graphql' || selectedDs?.type === 'static') && (
              <label style={labelStyle}>
                <span>{t('responseFields')}</span>
                <InputText
                  value={restFieldsStr}
                  onChange={(e) => handleRestFieldsChange(e.target.value)}
                  placeholder={t('responseFieldsPlaceholderTable')}
                  style={txtStyle}
                />
                <span style={{ fontSize: 10, color: 'var(--color-text-secondary)', lineHeight: 1.3 }}>
                  {selectedDs?.type === 'static'
                    ? t('responseFieldsHelpStatic')
                    : t('responseFieldsHelpFieldSelector')}
                </span>
              </label>
            )}
            <label style={labelStyle}>
              <span>{t('showHeader')}</span>
              <ToggleButton
                checked={(el.props['showHeader'] as boolean | undefined) ?? true}
                onChange={(e) => updateProps({ showHeader: e.value })}
                onLabel={t('yes')} offLabel={t('no')}
                pt={{ box: { style: { height: 22, fontSize: 11, padding: '0 10px', minWidth: 0 } } }}
                style={{ alignSelf: 'flex-start' }}
              />
            </label>
            <label style={labelStyle}>
              <span>{t('stripedRows')}</span>
              <ToggleButton
                checked={(el.props['striped'] as boolean | undefined) ?? false}
                onChange={(e) => updateProps({ striped: e.value })}
                onLabel={t('yes')} offLabel={t('no')}
                pt={{ box: { style: { height: 22, fontSize: 11, padding: '0 10px', minWidth: 0 } } }}
                style={{ alignSelf: 'flex-start' }}
              />
            </label>
            {/* #8 — grouping + subtotals + grand total */}
            <label style={labelStyle}>
              <span>{t('groupBy')}</span>
              <Dropdown
                value={(el.props['groupBy'] as string | undefined) ?? ''}
                options={[{ label: t('groupByNone'), value: '' }, ...columns.map((c) => ({ label: c.header || c.field, value: c.field }))]}
                onChange={(e) => updateProps({ groupBy: e.value || undefined })}
                style={dropStyle} pt={dropPt}
              />
            </label>
            <label style={labelStyle}>
              <span>{t('subtotals')}</span>
              <ToggleButton
                disabled={!el.props['groupBy']}
                checked={(el.props['subtotals'] as boolean | undefined) ?? false}
                onChange={(e) => updateProps({ subtotals: e.value })}
                onLabel={t('yes')} offLabel={t('no')}
                pt={{ box: { style: { height: 22, fontSize: 11, padding: '0 10px', minWidth: 0 } } }}
                style={{ alignSelf: 'flex-start' }}
              />
            </label>
            <label style={labelStyle}>
              <span>{t('showTotals')}</span>
              <ToggleButton
                checked={(el.props['showTotals'] as boolean | undefined) ?? false}
                onChange={(e) => updateProps({ showTotals: e.value })}
                onLabel={t('yes')} offLabel={t('no')}
                pt={{ box: { style: { height: 22, fontSize: 11, padding: '0 10px', minWidth: 0 } } }}
                style={{ alignSelf: 'flex-start' }}
              />
            </label>
            <div style={labelStyle}>
              <span>{t('columns')}</span>
              <TableColumnEditor
                columns={columns}
                fieldMeta={fieldMeta}
                // `value` (the cell value) first, then the row fields — both usable
                // in a conditional-color rule (e.g. "{{value}} < 0").
                fields={['value', ...fieldMeta.map((f) => f.key)]}
                dsAlias={selectedDs?.name ?? selectedDs?.queryKey ?? 'data'}
                onChange={(cols) => updateProps({ columns: cols })}
                onEditCalc={setEditCalcField}
                t={t}
              />
            </div>
          </div>

          {/* Edit a datasource calculated column with the full dialog (formula / assisted / AI). */}
          {selectedDs && editCalcField && (() => {
            const dsCols = (selectedDs.columns ?? []) as unknown as WizardColumn[];
            const editing = dsCols.find((c) => c.key === editCalcField) ?? null;
            const sample = selectedDs.type === 'static' ? selectedDs.data : selectedDs.sampleData;
            const sampleData = Array.isArray(sample) ? (sample as Record<string, unknown>[]) : [];
            return (
              <CalcColumnDialog
                open
                columns={dsCols}
                sampleData={sampleData}
                editing={editing}
                onConfirm={(updated) => {
                  if (onUpdateDatasource) {
                    onUpdateDatasource({
                      ...selectedDs,
                      columns: (selectedDs.columns ?? []).map((c) =>
                        c.key === updated.key
                          ? { ...c, label: updated.label, type: updated.type, currencyCode: updated.currencyCode, expression: updated.expression, isCalculated: true }
                          : c,
                      ),
                    });
                  }
                  setEditCalcField(null);
                }}
                onHide={() => setEditCalcField(null)}
              />
            );
          })()}
        </div>
      );
    }

    case 'chart': {
      const dsFields = selectedDs ? getFields(selectedDs) : liveFields;
      const fieldOptions = dsFields.map((f) => ({ label: f, value: f }));

      const chartType = String(el.props['chartType'] ?? 'bar');
      const isPie     = chartType === 'pie' || chartType === 'doughnut';
      const isScatter = chartType === 'scatter';
      const chartNeedsDs = !selectedDs && !singleDs;

      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
          {/* Datasource — badge (single) or dropdown (multi) */}
          {singleDs ? (
            <label style={labelStyle}><span>{t('datasource')}</span><DsBadge ds={singleDs} t={t} /></label>
          ) : hasDatasources ? (
            <label style={labelStyle}>
              <span>{t('datasource')}</span>
              <Dropdown
                value={(el.props['datasourceId'] as string | undefined) ?? null}
                options={opts}
                onChange={(e) => updateProps({ datasourceId: e.value as string, xField: undefined, yField: undefined })}
                style={dropStyle} pt={dropPt} placeholder={t('noneOption')}
              />
            </label>
          ) : null}

          {chartNeedsDs && (
            <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', fontStyle: 'italic', padding: '2px 0' }}>
              {t('noDatasourceConfigured')}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, opacity: chartNeedsDs ? 0.35 : 1, pointerEvents: chartNeedsDs ? 'none' : 'auto' }}>
            {(selectedDs?.type === 'rest-api' || selectedDs?.type === 'graphql' || selectedDs?.type === 'static') && (
              <label style={labelStyle}>
                <span>{t('responseFields')}</span>
                <InputText
                  value={restFieldsStr}
                  onChange={(e) => handleRestFieldsChange(e.target.value)}
                  placeholder={t('responseFieldsPlaceholderChart')}
                  style={txtStyle}
                />
                <span style={{ fontSize: 10, color: 'var(--color-text-secondary)', lineHeight: 1.3 }}>
                  {selectedDs?.type === 'static'
                    ? t('responseFieldsHelpStatic')
                    : t('responseFieldsHelpFieldSelectors')}
                </span>
              </label>
            )}
            <label style={labelStyle}>
              <span>{t('chartType')}</span>
              <Dropdown
                value={chartType}
                options={['bar','line','pie','doughnut','radar','scatter'].map((v) => ({ label: v, value: v }))}
                onChange={(e) => updateProps({ chartType: e.value })}
                style={dropStyle} pt={dropPt}
              />
            </label>
            {isPie && (
              <div style={{ fontSize: 10, color: '#6b7280', background: '#f0fdf4', borderRadius: 5, padding: '4px 8px', lineHeight: 1.5 }}>
                {t('pieNote')}
              </div>
            )}
            <label style={labelStyle}>
              <span>
                {isPie ? t('groupBy') : isScatter ? t('xFieldNumeric') : t('labelFieldX')}
              </span>
              {fieldOptions.length > 0 ? (
                <Dropdown
                  value={String(el.props['xField'] ?? '')}
                  options={fieldOptions}
                  onChange={(e) => updateProps({ xField: e.value })}
                  editable
                  placeholder={t('selectOrType')}
                  style={dropStyle} pt={dropPt}
                />
              ) : (
                <InputText
                  value={String(el.props['xField'] ?? '')}
                  onChange={(e) => updateProps({ xField: e.target.value })}
                  placeholder={isScatter ? t('xFieldPlaceholder') : t('categoryPlaceholder')}
                  style={txtStyle}
                />
              )}
            </label>
            <label style={labelStyle}>
              <span>
                {isPie ? t('fieldToSum') : isScatter ? t('yFieldNumeric') : t('valueFieldY')}
              </span>
              {fieldOptions.length > 0 ? (
                <Dropdown
                  value={String(el.props['yField'] ?? '')}
                  options={fieldOptions}
                  onChange={(e) => updateProps({ yField: e.value })}
                  editable
                  placeholder={t('selectOrType')}
                  style={dropStyle} pt={dropPt}
                />
              ) : (
                <InputText
                  value={String(el.props['yField'] ?? '')}
                  onChange={(e) => updateProps({ yField: e.target.value })}
                  placeholder={isScatter ? t('yFieldPlaceholder') : t('amountPlaceholder')}
                  style={txtStyle}
                />
              )}
            </label>
            {isScatter && (
              <div style={{ fontSize: 10, color: '#6b7280', background: '#eff6ff', borderRadius: 5, padding: '4px 8px', lineHeight: 1.5 }}>
                {t('scatterNote')}
              </div>
            )}
            <label style={labelStyle}>
              <span>{t('mainColor')}</span>
              <ColorField
                value={String(el.props['baseColor'] ?? '#2563eb')}
                swatchDefault="#2563eb"
                onCommit={(v) => updateProps({ baseColor: v ?? '#2563eb' })}
              />
            </label>
            <label style={labelStyle}>
              <span>{t('showLegend')}</span>
              <ToggleButton
                checked={(el.props['showLegend'] as boolean | undefined) ?? true}
                onChange={(e) => updateProps({ showLegend: e.value })}
                onLabel={t('yes')} offLabel={t('no')}
                pt={{ box: { style: { height: 22, fontSize: 11, padding: '0 10px', minWidth: 0 } } }}
                style={{ alignSelf: 'flex-start' }}
              />
            </label>
            {((el.props['showLegend'] as boolean | undefined) !== false) && !isPie && (
              <label style={labelStyle}>
                <span>{t('legendText')}</span>
                <InputText
                  value={String(el.props['label'] ?? 'Serie 1')}
                  onChange={(e) => updateProps({ label: e.target.value })}
                  placeholder={t('seriesNamePlaceholder')}
                  style={txtStyle}
                />
              </label>
            )}
            {((el.props['showLegend'] as boolean | undefined) !== false) && isPie && (
              <label style={labelStyle}>
                <span>{t('legendPosition')}</span>
                <Dropdown
                  value={String(el.props['legendPosition'] ?? 'bottom')}
                  options={[
                    { label: t('legendBottom'), value: 'bottom' },
                    { label: t('legendRight'),  value: 'right' },
                    { label: t('legendLeft'),   value: 'left' },
                  ]}
                  onChange={(e) => updateProps({ legendPosition: e.value })}
                  style={dropStyle} pt={dropPt}
                />
              </label>
            )}
          </div>
        </div>
      );
    }

    case 'qr':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
          <label style={labelStyle}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {t('defaultValue')}
              <i
                className="pi pi-info-circle"
                data-pr-tooltip={t('qrDefaultValueTooltip')}
                data-pr-position="left"
                style={{ fontSize: 10, color: 'var(--color-text-secondary)', cursor: 'help' }}
              />
            </span>
            <InputText value={String(el.props['value'] ?? '')} onChange={(e) => updateProps({ value: e.target.value })} style={txtStyle} placeholder="https://..." />
          </label>
          <label style={labelStyle}>
            <span>{t('errorCorrection')}</span>
            <Dropdown
              value={el.props['errorCorrection'] ?? 'M'}
              options={[
                { label: t('errorCorrectionL'), value: 'L' },
                { label: t('errorCorrectionM'), value: 'M' },
                { label: t('errorCorrectionQ'), value: 'Q' },
                { label: t('errorCorrectionH'), value: 'H' },
              ]}
              onChange={(e) => updateProps({ errorCorrection: e.value })}
              style={dropStyle} pt={dropPt}
            />
          </label>
          <label style={labelStyle}>
            <span>{t('margin')}</span>
            <InputNumber
              value={(el.props['margin'] as number | undefined) ?? 1}
              onValueChange={(e) => updateProps({ margin: e.value ?? 1 })}
              style={numStyle}
              inputStyle={numInput}
              min={0}
              max={10}
            />
          </label>
          <div style={{ fontSize: 10, color: 'var(--color-text-secondary)', fontStyle: 'italic', marginTop: 4, lineHeight: 1.4 }}>
            {t('qrNote')}
          </div>
        </div>
      );

    case 'barcode':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
          <label style={labelStyle}>
            <span>{t('value')}</span>
            <InputText value={String(el.props['value'] ?? '')} onChange={(e) => updateProps({ value: e.target.value })} style={txtStyle} />
          </label>
          <label style={labelStyle}>
            <span>{t('format')}</span>
            <Dropdown
              value={el.props['format'] ?? 'CODE128'}
              options={['CODE128','EAN-13','EAN-8','UPC-A','CODE39'].map((v) => ({ label: v, value: v }))}
              onChange={(e) => updateProps({ format: e.value })}
              style={dropStyle} pt={dropPt}
            />
          </label>
        </div>
      );

    case 'signature':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
          <label style={labelStyle}>
            <span>{t('signerName')}</span>
            <InputText value={String(el.props['signerName'] ?? '')} onChange={(e) => updateProps({ signerName: e.target.value })} style={txtStyle} />
          </label>
          <label style={labelStyle}>
            <span>{t('signerRole')}</span>
            <InputText value={String(el.props['signerRole'] ?? '')} onChange={(e) => updateProps({ signerRole: e.target.value })} style={txtStyle} />
          </label>
        </div>
      );

    case 'signature-field':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
          <label style={labelStyle}>
            <span>{t('signerRole')}</span>
            <InputText value={String(el.props['signerRole'] ?? '')} onChange={(e) => updateProps({ signerRole: e.target.value })} style={txtStyle} />
          </label>
          <label style={labelStyle}>
            <span>{t('docusealRequired')}</span>
            <ToggleButton
              checked={el.props['required'] !== false}
              onChange={(e) => updateProps({ required: e.value })}
              onLabel={t('yes')}
              offLabel={t('no')}
              style={{ width: 'fit-content' }}
            />
          </label>
          <p style={{ fontSize: 11, color: 'var(--color-text-secondary)', margin: 0 }}>{t('docusealFieldHint')}</p>
        </div>
      );

    case 'number':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
          {/* Static value — used when the element has no datasource binding (set in the Data tab). */}
          <label style={labelStyle}>
            <span>{t('staticValue')}</span>
            <InputNumber
              value={(el.props['value'] as number | undefined) ?? null}
              onValueChange={(e) => updateProps({ value: e.value ?? 0 })}
              style={numStyle}
              inputStyle={numInput}
              disabled={!!el.binding}
              placeholder={el.binding ? `{{${el.binding}}}` : undefined}
              mode="decimal"
              maxFractionDigits={10}
            />
          </label>
          <label style={labelStyle}>
            <span>{t('decimals')}</span>
            <InputNumber
              value={(el.props['decimals'] as number | undefined) ?? 2}
              onValueChange={(e) => updateProps({ decimals: e.value ?? 0 })}
              style={numStyle}
              inputStyle={numInput}
              min={0}
              max={10}
            />
          </label>
          <label style={labelStyle}>
            <span>{t('thousandsSeparator')}</span>
            <ToggleButton
              checked={el.props['thousandsSeparator'] !== false}
              onChange={(e) => updateProps({ thousandsSeparator: e.value })}
              onLabel={t('yes')} offLabel={t('no')}
              pt={{ box: { style: { height: 22, fontSize: 11, padding: '0 10px', minWidth: 0 } } }}
              style={{ alignSelf: 'flex-start' }}
            />
          </label>
          <label style={labelStyle}>
            <span>{t('prefix')}</span>
            <InputText value={String(el.props['prefix'] ?? '')} onChange={(e) => updateProps({ prefix: e.target.value })} placeholder="$" style={txtStyle} />
          </label>
          <label style={labelStyle}>
            <span>{t('suffix')}</span>
            <InputText value={String(el.props['suffix'] ?? '')} onChange={(e) => updateProps({ suffix: e.target.value })} placeholder="USD" style={txtStyle} />
          </label>
          <label style={labelStyle}>
            <span>{t('showSign')}</span>
            <ToggleButton
              checked={el.props['showSign'] === true}
              onChange={(e) => updateProps({ showSign: e.value })}
              onLabel={t('yes')} offLabel={t('no')}
              pt={{ box: { style: { height: 22, fontSize: 11, padding: '0 10px', minWidth: 0 } } }}
              style={{ alignSelf: 'flex-start' }}
            />
          </label>
        </div>
      );

    default:
      return (
        <div style={{ padding: 16, textAlign: 'center', fontSize: 12, color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
          {t('noSpecificProperties', { type: el.type })}
        </div>
      );
  }
}

// ─── Main panel ───────────────────────────────────────────────────────────────

const TYPE_ICONS: Record<string, string> = {
  text: 'pi-align-left', table: 'pi-table', chart: 'pi-chart-bar',
  qr: 'pi-qrcode', signature: 'pi-pen-to-square', 'page-number': 'pi-hashtag',
  image: 'pi-image', barcode: 'pi-barcode',
  conditional: 'pi-sitemap', shape: 'pi-stop', number: 'pi-sort-numeric-up',
};

// Inspector sections shown as an accordion (#5). Persist which ones the user
// leaves open across selections/reloads. Keys are stable per section so a type
// change (different visible sections) doesn't scramble the open state.
const PROPS_OPEN_LS_KEY = 'ga10:reportProps:openSections';
const PROPS_ORDER_LS_KEY = 'ga10:reportProps:order';
const PROPS_COLLAPSED_LS_KEY = 'rpt-properties-collapsed';
const PROPS_PANEL_WIDTH = 300;
const ALL_SECTION_KEYS = ['position', 'style', 'data', 'element'] as const;

// A draggable, collapsible inspector section (#5 / 3C). The drag handle is
// isolated (stopPropagation) so the header click still toggles expand/collapse.
function PropertySection({ id, header, open, onToggle, children }: {
  id: string;
  header: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : 1,
        border: '1px solid var(--color-border, #e5e7eb)',
        borderRadius: 6,
        marginBottom: 6,
        background: 'var(--color-surface, #fff)',
      }}
    >
      <div
        onClick={onToggle}
        style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px', cursor: 'pointer', userSelect: 'none', fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary, #374151)' }}
      >
        {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: dnd-kit drag handle; aria-label names the grab handle for AT while the spread attributes/listeners keep the pointer-drag behavior. */}
        <span
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
          aria-label="reorder"
          style={{ cursor: 'grab', display: 'flex', color: 'var(--color-text-secondary, #9ca3af)' }}
        >
          <i className="pi pi-bars" style={{ fontSize: 11 }} />
        </span>
        <i className={`pi ${open ? 'pi-chevron-down' : 'pi-chevron-right'}`} style={{ fontSize: 10 }} />
        <span>{header}</span>
      </div>
      <div style={{ display: open ? 'block' : 'none', borderTop: '1px solid var(--color-border-tertiary, #f3f4f6)', padding: '4px 2px 6px' }}>
        {children}
      </div>
    </div>
  );
}

export function PropertiesPanel({ selectedElements, pageId, dispatch, firstRender, datasources, onUpdateDatasource }: PropertiesPanelProps) {
  const t = useTranslations('reports.designer.properties');
  const el = selectedElements[0];

  const [openKeys, setOpenKeys] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [...ALL_SECTION_KEYS];
    try {
      const raw = window.localStorage.getItem(PROPS_OPEN_LS_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      return Array.isArray(parsed) ? (parsed as string[]) : [...ALL_SECTION_KEYS];
    } catch {
      return [...ALL_SECTION_KEYS];
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(PROPS_OPEN_LS_KEY, JSON.stringify(openKeys));
    } catch {
      /* ignore quota / privacy-mode errors */
    }
  }, [openKeys]);

  // Persisted section ORDER (#5 / 3C). A superset of all known keys so reordering
  // one element type's sections is remembered across element types.
  const [orderKeys, setOrderKeys] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [...ALL_SECTION_KEYS];
    try {
      const raw = window.localStorage.getItem(PROPS_ORDER_LS_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      if (Array.isArray(parsed)) {
        const known = (parsed as string[]).filter((k): k is string => (ALL_SECTION_KEYS as readonly string[]).includes(k));
        return [...known, ...ALL_SECTION_KEYS.filter((k) => !known.includes(k))];
      }
      return [...ALL_SECTION_KEYS];
    } catch {
      return [...ALL_SECTION_KEYS];
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(PROPS_ORDER_LS_KEY, JSON.stringify(orderKeys));
    } catch {
      /* ignore */
    }
  }, [orderKeys]);

  const sectionSensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor),
  );

  // Collapsible fixed panel (#5), matching the Components/Layers panels: a chevron
  // collapses it to a thin strip so the canvas gets the width back.
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try { return window.localStorage.getItem(PROPS_COLLAPSED_LS_KEY) === 'true'; } catch { return false; }
  });
  function toggleCollapsed() {
    setCollapsed((c) => {
      const next = !c;
      try { window.localStorage.setItem(PROPS_COLLAPSED_LS_KEY, String(next)); } catch { /* ignore */ }
      return next;
    });
  }
  const chevronBtn: React.CSSProperties = { border: 'none', background: 'none', cursor: 'pointer', padding: 4, borderRadius: 4, color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', lineHeight: 1, flexShrink: 0 };
  const rootStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', height: '100%', width: PROPS_PANEL_WIDTH, flexShrink: 0, borderLeft: '1px solid var(--color-border)', minWidth: 0, overflow: 'hidden' };

  if (collapsed) {
    return (
      <div style={{ width: 34, flexShrink: 0, display: 'flex', flexDirection: 'column', background: 'var(--color-surface, #fff)', borderLeft: '1px solid var(--color-border)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '7px 0', borderBottom: '1px solid var(--color-border)', minHeight: 34, flexShrink: 0 }}>
          <button type="button" onClick={toggleCollapsed} title={t('expand')} style={chevronBtn}>
            <i className="pi pi-chevron-left" style={{ fontSize: 10 }} />
          </button>
        </div>
      </div>
    );
  }

  if (!el) {
    return (
      <div style={rootStyle}>
        <div style={{ padding: '6px 8px', borderBottom: '1px solid var(--color-border)', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <span>{t('panelTitle')}</span>
          <button type="button" onClick={toggleCollapsed} title={t('collapse')} style={chevronBtn}>
            <i className="pi pi-chevron-right" style={{ fontSize: 10 }} />
          </button>
        </div>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
          {t('selectElement')}
        </div>
      </div>
    );
  }

  return (
    <div
      className={firstRender ? 'properties-panel--slide-in' : undefined}
      style={rootStyle}
    >
      <div style={{ padding: '6px 8px', borderBottom: '1px solid var(--color-border)', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          <i className={`pi ${(TYPE_ICONS[el.type] ?? 'pi-question')}`} style={{ marginRight: 4 }} />
          {el.type.toUpperCase()} {selectedElements.length > 1 && `(${selectedElements.length})`}
        </span>
        <button type="button" onClick={toggleCollapsed} title={t('collapse')} style={chevronBtn}>
          <i className="pi pi-chevron-right" style={{ fontSize: 10 }} />
        </button>
      </div>

      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, overflowY: 'auto', overflowX: 'hidden', paddingBottom: 72 }}>
          {el.type === 'shape' ? (
            <ShapeInspector el={el} pageId={pageId} dispatch={dispatch} t={t} />
          ) : (() => {
            // Build each available section, then render them in the persisted,
            // user-reorderable order (#5 / 3C). Content stays mounted (hidden when
            // collapsed) so per-tab local state survives collapse.
            const sectionNodes: Record<string, { header: string; node: React.ReactNode }> = {
              position: { header: t('tabPosition'), node: <PositionTab el={el} pageId={pageId} dispatch={dispatch} t={t} /> },
              ...(STYLE_TAB_TYPES.has(el.type)
                ? { style: { header: t('tabStyle'), node: <StyleTab el={el} pageId={pageId} dispatch={dispatch} datasources={datasources} t={t} /> } }
                : {}),
              ...(el.type !== 'table' && el.type !== 'pivot' && el.type !== 'chart' && el.type !== 'image' && el.type !== 'signature-field' && el.type !== 'page-number'
                ? { data: { header: t('tabData'), node: <DataTab el={el} pageId={pageId} dispatch={dispatch} datasources={datasources} t={t} /> } }
                : {}),
              // page-number has no element-specific properties (it auto-numbers),
              // so its Element section was just an empty "no properties" placeholder.
              ...(el.type !== 'page-number'
                ? { element: { header: t('tabElement'), node: <ElementTab el={el} pageId={pageId} dispatch={dispatch} datasources={datasources} onUpdateDatasource={onUpdateDatasource} t={t} /> } }
                : {}),
            };
            const orderedKeys = orderKeys.filter((k) => k in sectionNodes);
            return (
              <div style={{ fontSize: FS, padding: 6 }}>
                <DndContext
                  sensors={sectionSensors}
                  collisionDetection={closestCenter}
                  onDragEnd={(e: DragEndEvent) => {
                    const { active, over } = e;
                    if (!over || active.id === over.id) return;
                    setOrderKeys((prev) => {
                      const oldI = prev.indexOf(String(active.id));
                      const newI = prev.indexOf(String(over.id));
                      return oldI < 0 || newI < 0 ? prev : arrayMove(prev, oldI, newI);
                    });
                  }}
                >
                  <SortableContext items={orderedKeys} strategy={verticalListSortingStrategy}>
                    {orderedKeys.map((k) => (
                      <PropertySection
                        key={k}
                        id={k}
                        header={sectionNodes[k]!.header}
                        open={openKeys.includes(k)}
                        onToggle={() => setOpenKeys((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]))}
                      >
                        {sectionNodes[k]!.node}
                      </PropertySection>
                    ))}
                  </SortableContext>
                </DndContext>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
