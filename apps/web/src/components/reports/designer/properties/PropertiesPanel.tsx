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

// ─── Datasource selector option helper ───────────────────────────────────────

function dsLabel(ds: Datasource): string {
  return ds.name ?? ds.queryKey ?? ds.url ?? ds.id;
}

function dsOptions(datasources?: Datasource[]) {
  return [
    { label: '— ninguno —', value: null },
    ...(datasources ?? []).map((ds) => ({ label: dsLabel(ds), value: ds.id })),
  ];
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
        <InputNumber value={el.x} onValueChange={(e) => update({ x: e.value ?? 0 })} suffix=" pt" style={numStyle} inputStyle={numInput} min={0} />
      </label>
      <label style={labelStyle}>
        <span>Y</span>
        <InputNumber value={el.y} onValueChange={(e) => update({ y: e.value ?? 0 })} suffix=" pt" style={numStyle} inputStyle={numInput} min={0} />
      </label>
      <label style={labelStyle}>
        <span>Ancho</span>
        <InputNumber value={el.w} onValueChange={(e) => updateSize('w', e.value ?? 16)} suffix=" pt" style={numStyle} inputStyle={numInput} min={8} />
      </label>
      <label style={labelStyle}>
        <span>Alto</span>
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <InputNumber value={el.h} onValueChange={(e) => updateSize('h', e.value ?? 16)} suffix=" pt" style={{ flex: 1 }} inputStyle={numInput} min={8} />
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

function StyleTab({ el, pageId, dispatch }: { el: CanvasElement; pageId: string; dispatch: React.Dispatch<CanvasAction> }) {
  const s = el.style ?? {};

  function updateStyle(patch: Partial<typeof s>) {
    dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: el.id, patch: { style: { ...s, ...patch } } });
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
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

  // Fields available for binding from the selected datasource
  const selectedDsId = el.props['datasourceId'] as string | undefined;
  const selectedDs = datasources?.find((d) => d.id === selectedDsId);
  const bindingFields: string[] = (() => {
    if (!selectedDs) return [];
    if (selectedDs.select && selectedDs.select.length > 0) return selectedDs.select;
    if (selectedDs.fields && selectedDs.fields.length > 0) return selectedDs.fields;
    if (selectedDs.type === 'static' && Array.isArray(selectedDs.data) && selectedDs.data.length > 0) {
      const first = selectedDs.data[0];
      if (typeof first === 'object' && first !== null) return Object.keys(first as Record<string, unknown>);
    }
    return [];
  })();
  const bindingOptions = bindingFields.map((f) => ({ label: f, value: f }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
      {/* Datasource selector — only for scalar elements; array elements manage it in Elemento tab */}
      {!isArrayElement && opts.length > 1 && (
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
          <label style={labelStyle}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              Fórmula
              <i
                className="pi pi-info-circle"
                data-pr-tooltip="Expresión evaluada por el motor PDF al generar el documento. No se evalúa en el preview del diseñador.&#10;&#10;Ejemplos (reemplazá 'ds' con tu datasource):&#10;• SUM(ds.campo) — suma de todos los valores&#10;• COUNT(ds) — cantidad de registros&#10;• AVG(ds.campo) — promedio&#10;• MAX(ds.campo) — valor máximo&#10;• MIN(ds.campo) — valor mínimo&#10;• FIRST(ds.campo) — primer valor del listado&#10;&#10;Ejemplo real:&#10;SUM(producto_ingresos.ingresos)"
                data-pr-position="left"
                style={{ fontSize: 10, color: 'var(--color-text-secondary)', cursor: 'help' }}
              />
            </span>
            <InputText
              value={el.formula ?? ''}
              onChange={(e) => update({ formula: e.target.value || undefined })}
              placeholder="SUM(ds.campo)"
              style={{ ...txtStyle, fontFamily: 'monospace' }}
            />
            <span style={{ fontSize: 10, color: 'var(--color-warning, #92400e)', fontStyle: 'italic' }}>
              Solo aplica al generar el PDF, no en el preview.
            </span>
          </label>
        </>
      )}

      {/* Conditional expression — applies to all element types */}
      <label style={labelStyle}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          Condición de visualización
          <i
            className="pi pi-info-circle"
            data-pr-tooltip="Expresión booleana que controla si el elemento se muestra. Se evalúa en el motor PDF.&#10;&#10;Ejemplos:&#10;• {{activo}} === true&#10;• {{page}} === 1 (solo en primera página)&#10;• SUM(ds.ingresos) > 0&#10;• {{rol}} !== 'invitado'"
            data-pr-position="left"
            style={{ fontSize: 10, color: 'var(--color-text-secondary)', cursor: 'help' }}
          />
        </span>
        <InputText
          value={el.conditionalExpr ?? ''}
          onChange={(e) => update({ conditionalExpr: e.target.value || undefined })}
          placeholder="{{activo}} === true"
          style={{ ...txtStyle, fontFamily: 'monospace' }}
        />
        {isArrayElement && (
          <span style={{ fontSize: 10, color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
            Muestra u oculta toda la tabla según la condición.
          </span>
        )}
      </label>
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

  // Shared datasource for table / chart elements
  const selectedDatasourceId = el.props['datasourceId'] as string | undefined;
  const selectedDs = datasources?.find((d) => d.id === selectedDatasourceId);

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

      // Derive field names from the selected datasource + already-used column fields
      const datasourceFields: string[] = (() => {
        if (!selectedDs) return [];
        // REST/GraphQL: use live local state so dropdown updates as user types
        if (selectedDs.type === 'rest-api' || selectedDs.type === 'graphql') return liveFields;
        // static: derive from JSON keys when data has records; fall back to explicit live fields
        if (selectedDs.type === 'static') {
          const data = selectedDs.data;
          if (Array.isArray(data) && data.length > 0) {
            const first = data[0];
            if (typeof first === 'object' && first !== null)
              return Object.keys(first as Record<string, unknown>);
          }
          return liveFields;
        }
        // internal/prisma-query: fields stored on save by DatasourceEditor
        if (selectedDs.fields && selectedDs.fields.length > 0) return selectedDs.fields;
        return [];
      })();
      const usedFields = columns.map((c) => c.field).filter(Boolean);
      const availableFields = [...new Set([...datasourceFields, ...usedFields])];

      const tableNeedsDs = hasDatasources && !selectedDs;

      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
          {hasDatasources && (
            <label style={labelStyle}>
              <span>Datasource</span>
              <Dropdown
                value={(el.props['datasourceId'] as string | undefined) ?? null}
                options={opts}
                onChange={(e) => updateProps({ datasourceId: e.value, columns: [] })}
                style={dropStyle}
                pt={dropPt}
                placeholder="— ninguno —"
              />
            </label>
          )}

          {tableNeedsDs && (
            <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', fontStyle: 'italic', padding: '2px 0' }}>
              Seleccioná un datasource para configurar la tabla.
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
      const dsFields: string[] = (() => {
        if (!selectedDs) return [];
        if (selectedDs.type === 'rest-api' || selectedDs.type === 'graphql') return liveFields;
        if (selectedDs.type === 'static') {
          if (Array.isArray(selectedDs.data) && selectedDs.data.length > 0) {
            const first = selectedDs.data[0];
            if (typeof first === 'object' && first !== null) return Object.keys(first as Record<string, unknown>);
          }
          return liveFields;
        }
        if (selectedDs.fields && selectedDs.fields.length > 0) return selectedDs.fields;
        return [];
      })();
      const fieldOptions = dsFields.map((f) => ({ label: f, value: f }));

      const chartType = String(el.props['chartType'] ?? 'bar');
      const isPie = chartType === 'pie' || chartType === 'doughnut';
      const chartNeedsDs = hasDatasources && !selectedDs;

      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
          {hasDatasources && (
            <label style={labelStyle}>
              <span>Datasource</span>
              <Dropdown
                value={(el.props['datasourceId'] as string | undefined) ?? null}
                options={opts}
                onChange={(e) => updateProps({ datasourceId: e.value, xField: undefined, yField: undefined })}
                style={dropStyle}
                pt={dropPt}
                placeholder="— ninguno —"
              />
            </label>
          )}

          {chartNeedsDs && (
            <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', fontStyle: 'italic', padding: '2px 0' }}>
              Seleccioná un datasource para configurar el gráfico.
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
            <label style={labelStyle}>
              <span>{isPie ? 'Campo categoría (Etiquetas)' : 'Campo etiqueta (Eje X)'}</span>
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
                  placeholder="categoria"
                  style={txtStyle}
                />
              )}
            </label>
            <label style={labelStyle}>
              <span>{isPie ? 'Campo valores' : 'Campo valor (Eje Y)'}</span>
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
                  placeholder="monto"
                  style={txtStyle}
                />
              )}
            </label>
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
