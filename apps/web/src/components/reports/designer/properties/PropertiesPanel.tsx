'use client';
import React, { useState, useEffect } from 'react';
import { TabView, TabPanel } from 'primereact/tabview';
import { InputNumber } from 'primereact/inputnumber';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { ToggleButton } from 'primereact/togglebutton';
import { Tooltip } from 'primereact/tooltip';
import type { CanvasElement, Datasource } from '@ga10/shared';
import type { CanvasAction } from '@/hooks/useReportCanvas';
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

// ─── Datasource helpers ───────────────────────────────────────────────────────

function dsLabel(ds: Datasource): string {
  return ds.name ?? ds.queryKey ?? ds.model ?? ds.url ?? ds.id;
}

function dsTypeLabel(type: Datasource['type']): string {
  const MAP: Record<string, string> = { 'prisma-query': 'BD', 'internal': 'Interna', 'rest-api': 'REST', 'graphql': 'GraphQL', 'static': 'Estática' };
  return MAP[type] ?? type;
}

function dsOptions(datasources?: Datasource[]) {
  return [
    { label: '— ninguno —', value: null },
    ...(datasources ?? []).map((ds) => ({ label: dsLabel(ds), value: ds.id })),
  ];
}

// Resolve datasourceId — handles '__ds__' AI placeholder → first real datasource
function resolveDs(datasourceId: string | undefined, datasources?: Datasource[]): Datasource | undefined {
  if (!datasourceId) return undefined;
  return datasources?.find((d) => d.id === datasourceId)
    ?? (datasourceId === '__ds__' ? datasources?.[0] : undefined);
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
function DsBadge({ ds }: { ds: Datasource }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 8px', background: '#ede9fe', borderRadius: 6, fontSize: 11 }}>
      <i className="pi pi-database" style={{ fontSize: 10, color: '#6d28d9' }} />
      <span style={{ fontWeight: 600, color: '#4c1d95' }}>{dsTypeLabel(ds.type)}</span>
      <span style={{ color: '#7c3aed', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 140 }}>{dsLabel(ds)}</span>
    </div>
  );
}

// ─── Table column editor ──────────────────────────────────────────────────────

const FORMAT_OPTIONS = [
  { label: 'Texto',   value: 'text' },
  { label: 'Número',  value: 'number' },
  { label: 'Fecha',   value: 'date' },
  { label: 'Moneda',  value: 'currency' },
];

function SortableColumnRow({
  col,
  expanded,
  availableFields,
  onToggleExpand,
  onUpdate,
  onRemove,
}: {
  col: TableColumn;
  expanded: boolean;
  availableFields: string[];
  onToggleExpand: () => void;
  onUpdate: (patch: Partial<TableColumn>) => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: col.id });
  const fieldOptions = availableFields.map((f) => ({ label: f, value: f }));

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
          title="Visibilidad"
        />
        {/* Column label */}
        <span style={{ flex: 1, fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', opacity: col.visible === false ? 0.45 : 1 }}>
          {col.header || col.field || <span style={{ fontStyle: 'italic', color: 'var(--color-text-secondary)' }}>sin nombre</span>}
        </span>
        {/* Expand chevron */}
        <i className={`pi pi-chevron-${expanded ? 'up' : 'down'}`} style={{ fontSize: 9, color: 'var(--color-text-secondary)', flexShrink: 0 }} />
        {/* Drag handle — listeners only here, touchAction:none required for PointerSensor in scroll containers */}
        <span
          {...listeners}
          onClick={(e) => e.stopPropagation()}
          style={{ cursor: isDragging ? 'grabbing' : 'grab', color: 'var(--color-text-secondary)', padding: '0 4px', flexShrink: 0, lineHeight: 1, touchAction: 'none', display: 'flex', alignItems: 'center' }}
          title="Arrastrar para reordenar"
        >
          <i className="pi pi-bars" style={{ fontSize: 10 }} />
        </span>
        {/* Delete */}
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-danger)', padding: '0 2px', flexShrink: 0, lineHeight: 1 }}
          title="Eliminar columna"
        >
          <i className="pi pi-trash" style={{ fontSize: 10 }} />
        </button>
      </div>

      {/* Expanded detail */}
      {expanded && (
        <div style={{ padding: '6px 6px 8px', borderTop: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label style={labelStyle}>
            <span>Campo</span>
            {fieldOptions.length > 0 ? (
              <Dropdown
                value={col.field || null}
                options={fieldOptions}
                onChange={(e) => onUpdate({ field: (e.value as string) ?? '' })}
                editable
                placeholder="campo"
                style={dropStyle}
                pt={dropPt}
              />
            ) : (
              <InputText
                value={col.field}
                onChange={(e) => onUpdate({ field: e.target.value })}
                placeholder="campo"
                style={txtStyle}
              />
            )}
          </label>
          <label style={labelStyle}>
            <span>Encabezado</span>
            <InputText
              value={col.header}
              onChange={(e) => onUpdate({ header: e.target.value })}
              placeholder="Nombre columna"
              style={txtStyle}
            />
          </label>
          <label style={labelStyle}>
            <span>Ancho (pt)</span>
            <InputNumber
              value={col.width ?? null}
              onValueChange={(e) => onUpdate({ width: e.value ?? undefined })}
              style={numStyle}
              inputStyle={numInput}
              min={10}
              placeholder="auto"
            />
          </label>
          <label style={labelStyle}>
            <span>Formato</span>
            <Dropdown
              value={col.format ?? 'text'}
              options={FORMAT_OPTIONS}
              onChange={(e) => onUpdate({ format: e.value as TableColumn['format'] })}
              style={dropStyle}
              pt={dropPt}
            />
          </label>
          <label style={labelStyle}>
            <span>Color de texto</span>
            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <input
                type="color"
                value={col.color ?? '#000000'}
                onChange={(e) => onUpdate({ color: e.target.value })}
                style={{ width: H, height: H, padding: 2, border: '1px solid var(--color-border)', borderRadius: 4, cursor: 'pointer', flexShrink: 0 }}
              />
              <InputText
                value={col.color ?? ''}
                onChange={(e) => onUpdate({ color: e.target.value || undefined })}
                placeholder="heredar"
                style={{ ...txtStyle, fontFamily: 'monospace' }}
              />
            </div>
          </label>
          <label style={labelStyle}>
            <span>Fondo de celda</span>
            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <input
                type="color"
                value={col.backgroundColor ?? '#ffffff'}
                onChange={(e) => onUpdate({ backgroundColor: e.target.value })}
                style={{ width: H, height: H, padding: 2, border: '1px solid var(--color-border)', borderRadius: 4, cursor: 'pointer', flexShrink: 0 }}
              />
              <InputText
                value={col.backgroundColor ?? ''}
                onChange={(e) => onUpdate({ backgroundColor: e.target.value || undefined })}
                placeholder="transparente"
                style={{ ...txtStyle, fontFamily: 'monospace' }}
              />
            </div>
          </label>
        </div>
      )}
    </div>
  );
}

function TableColumnEditor({
  columns,
  availableFields,
  onChange,
}: {
  columns: TableColumn[];
  availableFields: string[];
  onChange: (cols: TableColumn[]) => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
  );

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
              availableFields={availableFields}
              onToggleExpand={() => setExpandedId(expandedId === col.id ? null : col.id)}
              onUpdate={(patch) => updateColumn(col.id, patch)}
              onRemove={() => removeColumn(col.id)}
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
        Agregar columna
      </button>
    </div>
  );
}

// ─── Tabs ─────────────────────────────────────────────────────────────────────

function PositionTab({ el, pageId, dispatch }: { el: CanvasElement; pageId: string; dispatch: React.Dispatch<CanvasAction> }) {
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
        <span>Ancho</span>
        <InputNumber value={el.w} onValueChange={(e) => updateSize('w', e.value ?? 16)}  style={numStyle} inputStyle={numInput} min={8} />
      </label>
      <label style={labelStyle}>
        <span>Alto</span>
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <InputNumber value={el.h} onValueChange={(e) => updateSize('h', e.value ?? 16)}  style={{ flex: 1 }} inputStyle={numInput} min={8} />
          <button
            type="button"
            onClick={() => setLockAspect((v) => !v)}
            style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 2, color: lockAspect ? 'var(--color-primary)' : 'var(--color-text-secondary)', height: H, display: 'flex', alignItems: 'center' }}
            title="Mantener proporción"
          >
            <i className={`pi ${lockAspect ? 'pi-lock' : 'pi-lock-open'}`} style={{ fontSize: 12 }} />
          </button>
        </div>
      </label>
      <label style={labelStyle}>
        <span>Visibilidad</span>
        <ToggleButton
          checked={el.visible}
          onChange={(e) => update({ visible: e.value })}
          onLabel="Visible" offLabel="Oculto"
          pt={{ box: { style: { height: 22, fontSize: 11, padding: '0 10px', minWidth: 0 } } }}
          style={{ alignSelf: 'flex-start' }}
        />
      </label>
    </div>
  );
}

// ─── Style presets ────────────────────────────────────────────────────────────

interface StylePreset {
  id: string;
  name: string;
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
  { id: 'h1',        name: 'Título 1',   preview: 'T1',
    style: { fontSize: 22, fontWeight: 'bold',   color: '#0f172a', textAlign: 'left' } },
  { id: 'h2',        name: 'Título 2',   preview: 'T2',
    style: { fontSize: 16, fontWeight: 'bold',   color: '#1e40af', textAlign: 'left' } },
  { id: 'h3',        name: 'Subtítulo',  preview: 'T3',
    style: { fontSize: 13, fontWeight: 'bold',   color: '#374151', textAlign: 'left' } },
  { id: 'body',      name: 'Cuerpo',     preview: 'Aa',
    style: { fontSize: 11, fontWeight: 'normal', color: '#374151', textAlign: 'left' } },
  { id: 'label',     name: 'Etiqueta',   preview: 'lb',
    style: { fontSize: 10, fontWeight: 'bold',   color: '#6b7280', textAlign: 'left' } },
  { id: 'quote',     name: 'Cita',       preview: '«»',
    style: { fontSize: 11, fontWeight: 'normal', fontStyle: 'italic', color: '#64748b', textAlign: 'left' } },
  { id: 'amount',    name: 'Monto',      preview: '$0',
    style: { fontSize: 14, fontWeight: 'bold',   color: '#059669', textAlign: 'right' } },
  { id: 'highlight', name: 'Destacado',  preview: '★',
    style: { fontSize: 12, fontWeight: 'bold',   color: '#ffffff', backgroundColor: '#2563eb', textAlign: 'center' } },
  { id: 'total',     name: 'Total',      preview: '∑',
    style: { fontSize: 13, fontWeight: 'bold',   color: '#0f172a', backgroundColor: '#f1f5f9', textAlign: 'right' } },
  { id: 'caption',   name: 'Nota',       preview: '…',
    style: { fontSize: 9,  fontWeight: 'normal', fontStyle: 'italic', color: '#9ca3af', textAlign: 'center' } },
];

function PresetChip({ preset, onApply }: { preset: StylePreset; onApply: (p: StylePreset) => void }) {
  const [hovered, setHovered] = useState(false);
  const previewFontSize = Math.min(preset.style.fontSize ?? 11, 14);
  return (
    <button
      type="button"
      title={preset.name}
      onClick={() => onApply(preset)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'stretch',
        background: hovered ? '#f8faff' : '#fff',
        border: `1px solid ${hovered ? '#93c5fd' : '#e5e7eb'}`,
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
        color: hovered ? '#2563eb' : '#9ca3af',
        textAlign: 'center', letterSpacing: '0.02em',
        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        transition: 'color 0.12s',
      }}>
        {preset.name}
      </span>
    </button>
  );
}

function StyleTab({ el, pageId, dispatch }: { el: CanvasElement; pageId: string; dispatch: React.Dispatch<CanvasAction> }) {
  const s = el.style ?? {};

  function updateStyle(patch: Partial<typeof s>) {
    dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: el.id, patch: { style: { ...s, ...patch } } });
  }

  function applyPreset(preset: StylePreset) {
    dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: el.id, patch: { style: { ...s, ...preset.style } } });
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
            Presets
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 5 }}>
          {STYLE_PRESETS.map((p) => <PresetChip key={p.id} preset={p} onApply={applyPreset} />)}
        </div>
      </div>

      {/* Divider */}
      <div style={{ height: 1, background: 'var(--color-border)' }} />
      <label style={labelStyle}>
        <span>Tamaño de fuente</span>
        <InputNumber value={s.fontSize ?? 12} onValueChange={(e) => updateStyle({ fontSize: e.value ?? 12 })} suffix=" px" style={numStyle} inputStyle={numInput} min={6} max={200} />
      </label>
      <label style={labelStyle}>
        <span>Peso de fuente</span>
        <Dropdown
          value={s.fontWeight ?? 'normal'}
          options={[{ label: 'Normal', value: 'normal' }, { label: 'Negrita', value: 'bold' }]}
          onChange={(e) => updateStyle({ fontWeight: e.value as 'normal' | 'bold' })}
          style={dropStyle} pt={dropPt}
        />
      </label>
      <label style={labelStyle}>
        <span>Estilo de fuente</span>
        <ToggleButton
          checked={s.fontStyle === 'italic'}
          onChange={(e) => updateStyle({ fontStyle: e.value ? 'italic' : 'normal' })}
          onLabel="Cursiva" offLabel="Normal"
          pt={{ box: { style: { height: 22, fontSize: 11, padding: '0 10px', minWidth: 0, fontStyle: s.fontStyle === 'italic' ? 'italic' : 'normal' } } }}
          style={{ alignSelf: 'flex-start' }}
        />
      </label>
      <label style={labelStyle}>
        <span>Alineación</span>
        <Dropdown
          value={s.textAlign ?? 'left'}
          options={[
            { label: 'Izquierda',   value: 'left' },
            { label: 'Centro',      value: 'center' },
            { label: 'Derecha',     value: 'right' },
            { label: 'Justificado', value: 'justify' },
          ]}
          onChange={(e) => updateStyle({ textAlign: e.value as 'left' | 'center' | 'right' | 'justify' })}
          style={dropStyle} pt={dropPt}
        />
      </label>
      <label style={labelStyle}>
        <span>Color de texto</span>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input
            type="color"
            value={s.color ?? '#000000'}
            onChange={(e) => updateStyle({ color: e.target.value })}
            style={{ width: H, height: H, padding: 2, border: '1px solid var(--color-border)', borderRadius: 4, cursor: 'pointer', flexShrink: 0 }}
          />
          <InputText value={s.color ?? '#000000'} onChange={(e) => updateStyle({ color: e.target.value })} style={{ ...txtStyle, fontFamily: 'monospace' }} />
        </div>
      </label>
      <label style={labelStyle}>
        <span>Color de fondo</span>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input
            type="color"
            value={s.backgroundColor ?? '#ffffff'}
            onChange={(e) => updateStyle({ backgroundColor: e.target.value })}
            style={{ width: H, height: H, padding: 2, border: '1px solid var(--color-border)', borderRadius: 4, cursor: 'pointer', flexShrink: 0 }}
          />
          <InputText value={s.backgroundColor ?? ''} onChange={(e) => updateStyle({ backgroundColor: e.target.value })} placeholder="transparente" style={{ ...txtStyle, fontFamily: 'monospace' }} />
        </div>
      </label>
      <label style={labelStyle}>
        <span>Grosor de borde</span>
        <InputNumber value={s.borderWidth ?? 0} onValueChange={(e) => updateStyle({ borderWidth: e.value ?? 0 })} suffix=" px" style={numStyle} inputStyle={numInput} min={0} max={20} />
      </label>
      <label style={labelStyle}>
        <span>Radio de esquina</span>
        <InputNumber value={s.borderRadius ?? 0} onValueChange={(e) => updateStyle({ borderRadius: e.value ?? 0 })} suffix=" px" style={numStyle} inputStyle={numInput} min={0} />
      </label>
    </div>
  );
}

// ─── Expression Builder ───────────────────────────────────────────────────────

const FORMULA_FNS = [
  { label: 'SUM — Suma',       value: 'SUM',   needsField: true  },
  { label: 'COUNT — Conteo',   value: 'COUNT', needsField: false },
  { label: 'AVG — Promedio',   value: 'AVG',   needsField: true  },
  { label: 'MAX — Máximo',     value: 'MAX',   needsField: true  },
  { label: 'MIN — Mínimo',     value: 'MIN',   needsField: true  },
  { label: 'FIRST — Primero',  value: 'FIRST', needsField: true  },
  { label: 'LAST — Último',    value: 'LAST',  needsField: true  },
];

const COND_OPS = [
  { label: '= igual a',      value: '===' },
  { label: '≠ distinto de',  value: '!==' },
  { label: '> mayor que',    value: '>'   },
  { label: '< menor que',    value: '<'   },
  { label: '≥ mayor/igual',  value: '>='  },
  { label: '≤ menor/igual',  value: '<='  },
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
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  mode: 'formula' | 'condition';
  fields: string[];
  dsAlias: string;
  placeholder: string;
  hint?: string;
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
      if (data.expression) { onChange(data.expression); setAiHint(data.explanation ?? null); }
    } catch (e) { setAiError(e instanceof Error ? e.message : String(e)); }
    finally { setAiLoading(false); }
  }

  const TAB_W = 28;
  const TAB_H = 22;

  const tabs: { key: ExprMode; icon: string; title: string }[] = [
    { key: 'raw',      icon: 'pi-code',     title: 'Expresión directa' },
    { key: 'assisted', icon: 'pi-sliders-h',title: 'Constructor guiado' },
    { key: 'ai',       icon: 'pi-sparkles', title: 'Generar con IA' },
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
                  options={FORMULA_FNS}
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
                    placeholder="campo"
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
                  Aplicar →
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
                  placeholder="campo"
                  style={{ flex: '1 1 80px', minWidth: 70, height: H, fontSize: 11 }}
                  pt={{ input: { style: { height: H - 2, padding: '0 6px', fontSize: 11, display: 'flex', alignItems: 'center', lineHeight: `${H - 2}px` } } }}
                />
                <Dropdown
                  value={condOp}
                  options={COND_OPS}
                  onChange={(e) => setCondOp(e.value as string)}
                  style={{ flex: '0 0 100px', height: H, fontSize: 11 }}
                  pt={{ input: { style: { height: H - 2, padding: '0 6px', fontSize: 11, display: 'flex', alignItems: 'center', lineHeight: `${H - 2}px` } } }}
                />
                <InputText
                  value={condVal}
                  onChange={(e) => setCondVal(e.target.value)}
                  placeholder="valor"
                  style={{ flex: '1 1 55px', minWidth: 50, height: H, fontSize: 11, padding: '0 6px' }}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <code style={{ fontSize: 10, color: '#6366f1', background: '#eef2ff', padding: '2px 6px', borderRadius: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 120 }}>
                  {`${condField.startsWith('{{') ? condField : `{{${condField}}}`} ${condOp} ${condVal}`}
                </code>
                <button type="button" onClick={buildCondition} style={{ fontSize: 11, color: '#2563eb', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, padding: '2px 6px' }}>
                  Aplicar →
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
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder={exprType === 'formula' ? 'ej. suma de ingresos con IVA del 16%' : 'ej. solo mostrar si el elemento está activo'}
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
            {!aiHint && !aiError && <span style={{ fontSize: 10, color: '#a78bfa' }}>Ctrl+Enter para generar</span>}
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
              {aiLoading ? 'Generando…' : 'Generar'}
            </button>
          </div>
        </div>
      )}

      {/* Current value preview when not in raw mode */}
      {activeMode !== 'raw' && value && (
        <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
          <code style={{ fontSize: 10, color: '#059669', background: '#f0fdf4', padding: '2px 6px', borderRadius: 4, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {value}
          </code>
          <button type="button" onClick={() => onChange('')} title="Limpiar" style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#9ca3af', padding: 2, fontSize: 10 }}>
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
}: {
  el: CanvasElement;
  pageId: string;
  dispatch: React.Dispatch<CanvasAction>;
  datasources?: Datasource[];
}) {
  function update(patch: Partial<CanvasElement>) {
    dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: el.id, patch });
  }
  function updateProps(patch: Record<string, unknown>) {
    dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: el.id, patch: { props: { ...el.props, ...patch } } });
  }

  // table/chart bind to an array via datasourceId (configured in "Elemento" tab) — no scalar binding
  const isArrayElement = el.type === 'table' || el.type === 'chart';
  const opts = dsOptions(datasources);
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
            <span>Datasource</span>
            <DsBadge ds={singleDs} />
          </label>
        ) : opts.length > 1 ? (
          <label style={labelStyle}>
            <span>Datasource</span>
            <Dropdown
              value={(el.props['datasourceId'] as string | undefined) ?? null}
              options={opts}
              onChange={(e) => update({ props: { ...el.props, datasourceId: e.value }, binding: undefined })}
              style={dropStyle}
              pt={dropPt}
              placeholder="— ninguno —"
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
              Binding de campo
              <i
                className="pi pi-info-circle"
                data-pr-tooltip="Ejemplos:&#10;• currentDate — fecha actual&#10;• reportHash — hash del documento&#10;• page — número de página&#10;• totalPages — total de páginas&#10;• verifyUrl — URL de verificación&#10;• [param] — parámetro de la plantilla"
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
                placeholder="Seleccioná un campo"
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
            label="Fórmula"
            value={el.formula ?? ''}
            onChange={(v) => update({ formula: v || undefined })}
            mode="formula"
            fields={bindingFields}
            dsAlias={resolveDs(el.props['datasourceId'] as string | undefined, datasources)?.name
              ?? resolveDs(el.props['datasourceId'] as string | undefined, datasources)?.queryKey
              ?? resolveDs(el.props['datasourceId'] as string | undefined, datasources)?.model
              ?? 'ds'}
            placeholder="SUM(ds.campo)"
            hint="Solo aplica al generar el PDF, no en el preview."
          />
        </>
      )}

      {/* Conditional expression — applies to all element types */}
      <ExpressionBuilder
        label={isArrayElement ? 'Condición de visualización (tabla)' : 'Condición de visualización'}
        value={el.conditionalExpr ?? ''}
        onChange={(v) => update({ conditionalExpr: v || undefined })}
        mode="condition"
        fields={bindingFields}
        dsAlias="ds"
        placeholder="{{activo}} === true"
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
}: {
  el: CanvasElement;
  pageId: string;
  dispatch: React.Dispatch<CanvasAction>;
  datasources?: Datasource[];
  onUpdateDatasource?: (ds: Datasource) => void;
}) {
  function updateProps(patch: Record<string, unknown>) {
    dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: el.id, patch: { props: { ...el.props, ...patch } } });
  }

  const opts = dsOptions(datasources);
  const hasDatasources = opts.length > 1;
  const singleDs = (datasources?.length ?? 0) === 1 ? datasources![0] : undefined;

  // Shared datasource for table / chart elements — resolves __ds__ placeholder
  const selectedDatasourceId = el.props['datasourceId'] as string | undefined;
  const selectedDs = resolveDs(selectedDatasourceId, datasources) ?? singleDs;

  // Local state for explicit response fields (REST/GraphQL/Static with empty JSON)
  const [restFieldsStr, setRestFieldsStr] = useState('');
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
            <span>Contenido</span>
            <InputText value={String(el.props['content'] ?? '')} onChange={(e) => updateProps({ content: e.target.value })} style={txtStyle} />
          </label>
          <label style={labelStyle}>
            <span>Placeholder</span>
            <InputText value={String(el.props['placeholder'] ?? '')} onChange={(e) => updateProps({ placeholder: e.target.value })} style={txtStyle} />
          </label>
        </div>
      );

    case 'image':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
          <label style={labelStyle}>
            <span>URL de imagen</span>
            <InputText value={String(el.props['src'] ?? '')} onChange={(e) => updateProps({ src: e.target.value })} placeholder="https://..." style={txtStyle} />
          </label>
          <label style={labelStyle}>
            <span>Ajuste</span>
            <Dropdown
              value={el.props['fit'] ?? 'contain'}
              options={[
                { label: 'Contener', value: 'contain' },
                { label: 'Cubrir',   value: 'cover' },
                { label: 'Rellenar', value: 'fill' },
                { label: 'Ninguno',  value: 'none' },
              ]}
              onChange={(e) => updateProps({ fit: e.value })}
              style={dropStyle} pt={dropPt}
            />
          </label>
        </div>
      );

    case 'table': {
      const columns: TableColumn[] = Array.isArray(el.props['columns'])
        ? (el.props['columns'] as TableColumn[])
        : [];

      const dsFields = selectedDs ? getFields(selectedDs) : liveFields;
      const usedFields = columns.map((c) => c.field).filter(Boolean);
      const availableFields = [...new Set([...dsFields, ...usedFields])];
      const tableNeedsDs = !selectedDs && !singleDs;

      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
          {/* Datasource — badge (single) or dropdown (multi) */}
          {singleDs ? (
            <label style={labelStyle}><span>Datasource</span><DsBadge ds={singleDs} /></label>
          ) : hasDatasources ? (
            <label style={labelStyle}>
              <span>Datasource</span>
              <Dropdown
                value={(el.props['datasourceId'] as string | undefined) ?? null}
                options={opts}
                onChange={(e) => updateProps({ datasourceId: e.value as string, columns: [] })}
                style={dropStyle} pt={dropPt} placeholder="— ninguno —"
              />
            </label>
          ) : null}

          {tableNeedsDs && (
            <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', fontStyle: 'italic', padding: '2px 0' }}>
              No hay datasource configurado.
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, opacity: tableNeedsDs ? 0.35 : 1, pointerEvents: tableNeedsDs ? 'none' : 'auto' }}>
            {(selectedDs?.type === 'rest-api' || selectedDs?.type === 'graphql' || selectedDs?.type === 'static') && (
              <label style={labelStyle}>
                <span>Campos de respuesta</span>
                <InputText
                  value={restFieldsStr}
                  onChange={(e) => handleRestFieldsChange(e.target.value)}
                  placeholder="id, nombre, estado"
                  style={txtStyle}
                />
                <span style={{ fontSize: 10, color: 'var(--color-text-secondary)', lineHeight: 1.3 }}>
                  {selectedDs?.type === 'static'
                    ? 'Separados por coma — se usan cuando el JSON no tiene registros'
                    : 'Separados por coma — disponibles en el selector de campo'}
                </span>
              </label>
            )}
            <label style={labelStyle}>
              <span>Filas por página</span>
              <InputNumber
                value={(el.props['pageSize'] as number | undefined) ?? 10}
                onValueChange={(e) => updateProps({ pageSize: e.value ?? 10 })}
                style={numStyle}
                inputStyle={numInput}
                min={1}
                max={500}
              />
            </label>
            <label style={labelStyle}>
              <span>Mostrar encabezado</span>
              <ToggleButton
                checked={(el.props['showHeader'] as boolean | undefined) ?? true}
                onChange={(e) => updateProps({ showHeader: e.value })}
                onLabel="Sí" offLabel="No"
                pt={{ box: { style: { height: 22, fontSize: 11, padding: '0 10px', minWidth: 0 } } }}
                style={{ alignSelf: 'flex-start' }}
              />
            </label>
            <label style={labelStyle}>
              <span>Filas alternadas</span>
              <ToggleButton
                checked={(el.props['striped'] as boolean | undefined) ?? false}
                onChange={(e) => updateProps({ striped: e.value })}
                onLabel="Sí" offLabel="No"
                pt={{ box: { style: { height: 22, fontSize: 11, padding: '0 10px', minWidth: 0 } } }}
                style={{ alignSelf: 'flex-start' }}
              />
            </label>
            <div style={labelStyle}>
              <span>Columnas</span>
              <TableColumnEditor
                columns={columns}
                availableFields={availableFields}
                onChange={(cols) => updateProps({ columns: cols })}
              />
            </div>
          </div>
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
            <label style={labelStyle}><span>Datasource</span><DsBadge ds={singleDs} /></label>
          ) : hasDatasources ? (
            <label style={labelStyle}>
              <span>Datasource</span>
              <Dropdown
                value={(el.props['datasourceId'] as string | undefined) ?? null}
                options={opts}
                onChange={(e) => updateProps({ datasourceId: e.value as string, xField: undefined, yField: undefined })}
                style={dropStyle} pt={dropPt} placeholder="— ninguno —"
              />
            </label>
          ) : null}

          {chartNeedsDs && (
            <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', fontStyle: 'italic', padding: '2px 0' }}>
              No hay datasource configurado.
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, opacity: chartNeedsDs ? 0.35 : 1, pointerEvents: chartNeedsDs ? 'none' : 'auto' }}>
            {(selectedDs?.type === 'rest-api' || selectedDs?.type === 'graphql' || selectedDs?.type === 'static') && (
              <label style={labelStyle}>
                <span>Campos de respuesta</span>
                <InputText
                  value={restFieldsStr}
                  onChange={(e) => handleRestFieldsChange(e.target.value)}
                  placeholder="id, nombre, monto"
                  style={txtStyle}
                />
                <span style={{ fontSize: 10, color: 'var(--color-text-secondary)', lineHeight: 1.3 }}>
                  {selectedDs?.type === 'static'
                    ? 'Separados por coma — se usan cuando el JSON no tiene registros'
                    : 'Separados por coma — disponibles en los selectores de campo'}
                </span>
              </label>
            )}
            <label style={labelStyle}>
              <span>Tipo de gráfico</span>
              <Dropdown
                value={chartType}
                options={['bar','line','pie','doughnut','radar','scatter'].map((v) => ({ label: v, value: v }))}
                onChange={(e) => updateProps({ chartType: e.value })}
                style={dropStyle} pt={dropPt}
              />
            </label>
            {isPie && (
              <div style={{ fontSize: 10, color: '#6b7280', background: '#f0fdf4', borderRadius: 5, padding: '4px 8px', lineHeight: 1.5 }}>
                Agrupa las filas por el campo elegido y suma (o cuenta) los valores.
              </div>
            )}
            <label style={labelStyle}>
              <span>
                {isPie ? 'Agrupar por' : isScatter ? 'Campo X (numérico)' : 'Campo etiqueta (Eje X)'}
              </span>
              {fieldOptions.length > 0 ? (
                <Dropdown
                  value={String(el.props['xField'] ?? '')}
                  options={fieldOptions}
                  onChange={(e) => updateProps({ xField: e.value })}
                  editable
                  placeholder="Seleccionar o escribir..."
                  style={dropStyle} pt={dropPt}
                />
              ) : (
                <InputText
                  value={String(el.props['xField'] ?? '')}
                  onChange={(e) => updateProps({ xField: e.target.value })}
                  placeholder={isScatter ? 'campo_x' : 'categoria'}
                  style={txtStyle}
                />
              )}
            </label>
            <label style={labelStyle}>
              <span>
                {isPie ? 'Campo a sumar (vacío = contar)' : isScatter ? 'Campo Y (numérico)' : 'Campo valor (Eje Y)'}
              </span>
              {fieldOptions.length > 0 ? (
                <Dropdown
                  value={String(el.props['yField'] ?? '')}
                  options={fieldOptions}
                  onChange={(e) => updateProps({ yField: e.value })}
                  editable
                  placeholder="Seleccionar o escribir..."
                  style={dropStyle} pt={dropPt}
                />
              ) : (
                <InputText
                  value={String(el.props['yField'] ?? '')}
                  onChange={(e) => updateProps({ yField: e.target.value })}
                  placeholder={isScatter ? 'campo_y' : 'monto'}
                  style={txtStyle}
                />
              )}
            </label>
            {isScatter && (
              <div style={{ fontSize: 10, color: '#6b7280', background: '#eff6ff', borderRadius: 5, padding: '4px 8px', lineHeight: 1.5 }}>
                Scatter requiere dos campos numéricos. Cada fila genera un punto (X, Y).
              </div>
            )}
            <label style={labelStyle}>
              <span>Color principal</span>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="color"
                  value={String(el.props['baseColor'] ?? '#2563eb')}
                  onChange={(e) => updateProps({ baseColor: e.target.value })}
                  style={{ width: 22, height: 22, padding: 2, border: '1px solid var(--color-border)', borderRadius: 4, cursor: 'pointer', flexShrink: 0 }}
                />
                <InputText
                  value={String(el.props['baseColor'] ?? '#2563eb')}
                  onChange={(e) => updateProps({ baseColor: e.target.value })}
                  style={{ ...txtStyle, fontFamily: 'monospace' }}
                />
              </div>
            </label>
            <label style={labelStyle}>
              <span>Mostrar leyenda</span>
              <ToggleButton
                checked={(el.props['showLegend'] as boolean | undefined) ?? true}
                onChange={(e) => updateProps({ showLegend: e.value })}
                onLabel="Sí" offLabel="No"
                pt={{ box: { style: { height: 22, fontSize: 11, padding: '0 10px', minWidth: 0 } } }}
                style={{ alignSelf: 'flex-start' }}
              />
            </label>
            {((el.props['showLegend'] as boolean | undefined) !== false) && !isPie && (
              <label style={labelStyle}>
                <span>Texto de leyenda (Serie)</span>
                <InputText
                  value={String(el.props['label'] ?? 'Serie 1')}
                  onChange={(e) => updateProps({ label: e.target.value })}
                  placeholder="Nombre de la serie"
                  style={txtStyle}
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
              Valor por defecto
              <i
                className="pi pi-info-circle"
                data-pr-tooltip="Si usas la pestaña 'Datos' para hacer el QR dinámico, esto se usará como valor temporal. Caso contrario, este es el valor que tendrá el QR."
                data-pr-position="left"
                style={{ fontSize: 10, color: 'var(--color-text-secondary)', cursor: 'help' }}
              />
            </span>
            <InputText value={String(el.props['value'] ?? '')} onChange={(e) => updateProps({ value: e.target.value })} style={txtStyle} placeholder="https://..." />
          </label>
          <label style={labelStyle}>
            <span>Corrección de error</span>
            <Dropdown
              value={el.props['errorCorrection'] ?? 'M'}
              options={[
                { label: 'L (7%) - Menos denso', value: 'L' },
                { label: 'M (15%) - Normal', value: 'M' },
                { label: 'Q (25%) - Alto', value: 'Q' },
                { label: 'H (30%) - Muy alto', value: 'H' },
              ]}
              onChange={(e) => updateProps({ errorCorrection: e.value })}
              style={dropStyle} pt={dropPt}
            />
          </label>
          <label style={labelStyle}>
            <span>Margen (Quiet Zone)</span>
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
            Nota: Podes cambiar el color y fondo del QR desde la pestaña "Estilo". Para hacerlo dinámico con tu base de datos, usá la pestaña "Datos".
          </div>
        </div>
      );

    case 'barcode':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
          <label style={labelStyle}>
            <span>Valor</span>
            <InputText value={String(el.props['value'] ?? '')} onChange={(e) => updateProps({ value: e.target.value })} style={txtStyle} />
          </label>
          <label style={labelStyle}>
            <span>Formato</span>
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
            <span>Nombre del firmante</span>
            <InputText value={String(el.props['signerName'] ?? '')} onChange={(e) => updateProps({ signerName: e.target.value })} style={txtStyle} />
          </label>
          <label style={labelStyle}>
            <span>Cargo</span>
            <InputText value={String(el.props['signerRole'] ?? '')} onChange={(e) => updateProps({ signerRole: e.target.value })} style={txtStyle} />
          </label>
        </div>
      );

    default:
      return (
        <div style={{ padding: 16, textAlign: 'center', fontSize: 12, color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
          Sin propiedades específicas para «{el.type}»
        </div>
      );
  }
}

// ─── Main panel ───────────────────────────────────────────────────────────────

const TYPE_ICONS: Record<string, string> = {
  text: 'pi-align-left', table: 'pi-table', chart: 'pi-chart-bar',
  qr: 'pi-qrcode', signature: 'pi-pen-to-square', 'page-number': 'pi-hashtag',
  image: 'pi-image', barcode: 'pi-barcode', subreport: 'pi-file',
  conditional: 'pi-sitemap', shape: 'pi-stop',
};

export function PropertiesPanel({ selectedElements, pageId, dispatch, firstRender, datasources, onUpdateDatasource }: PropertiesPanelProps) {
  const el = selectedElements[0];

  if (!el) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
        <div style={{ padding: '6px 8px', borderBottom: '1px solid var(--color-border)', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', flexShrink: 0 }}>
          PROPIEDADES
        </div>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
          Seleccioná un elemento
        </div>
      </div>
    );
  }

  return (
    <div
      className={firstRender ? 'properties-panel--slide-in' : undefined}
      style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}
    >
      <div style={{ padding: '6px 8px', borderBottom: '1px solid var(--color-border)', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', flexShrink: 0 }}>
        <i className={`pi ${(TYPE_ICONS[el.type] ?? 'pi-question')}`} style={{ marginRight: 4 }} />
        {el.type.toUpperCase()} {selectedElements.length > 1 && `(${selectedElements.length})`}
      </div>

      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, overflowY: 'auto', overflowX: 'hidden', paddingBottom: 72 }}>
          <TabView style={{ fontSize: FS }}>
            <TabPanel header="Posición">
              <PositionTab el={el} pageId={pageId} dispatch={dispatch} />
            </TabPanel>
            <TabPanel header="Estilo">
              <StyleTab el={el} pageId={pageId} dispatch={dispatch} />
            </TabPanel>
            {el.type !== 'table' && el.type !== 'chart' && el.type !== 'image' && (
              <TabPanel header="Datos">
                <DataTab el={el} pageId={pageId} dispatch={dispatch} datasources={datasources} />
              </TabPanel>
            )}
            <TabPanel header="Elemento">
              <ElementTab el={el} pageId={pageId} dispatch={dispatch} datasources={datasources} onUpdateDatasource={onUpdateDatasource} />
            </TabPanel>
          </TabView>
        </div>
      </div>
    </div>
  );
}
