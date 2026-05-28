'use client';
import React, { useRef } from 'react';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { InputNumber } from 'primereact/inputnumber';
import { Menu } from 'primereact/menu';
import type { MenuItem } from 'primereact/menuitem';
import { useTranslations } from 'next-intl';
import type { UseReportCanvasReturn } from '@/hooks/useReportCanvas';
import type { PageSize, PageOrientation, ElementType } from '@ga10/shared';

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;

interface DesignerToolbarProps {
  canvas: UseReportCanvasReturn;
  zoom: number;
  onZoomChange: (z: number) => void;
  onSave: () => void;
  onPreview: () => void;
  onPublish?: () => void;
  onOpenData?: () => void;
  saveStatus: 'saved' | 'unsaved' | 'saving';
  templateName: string;
  templateVersion?: string;
  canPublish?: boolean;
  onShowShortcuts: () => void;
}

const PAGE_SIZE_OPTIONS: { label: string; value: PageSize }[] = [
  { label: 'A4',     value: 'A4' },
  { label: 'A3',     value: 'A3' },
  { label: 'A5',     value: 'A5' },
  { label: 'Letter', value: 'Letter' },
  { label: 'Legal',  value: 'Legal' },
];

const STATUS_DOT: Record<string, { color: string; label: string }> = {
  saved:   { color: '#22c55e', label: 'Guardado' },
  unsaved: { color: '#f59e0b', label: 'Sin guardar' },
  saving:  { color: '#6b7280', label: 'Guardando...' },
};

// Simple inline vertical separator — avoids PrimeReact Divider quirks in flex
function Sep() {
  return (
    <span style={{
      display: 'inline-block',
      width: 1,
      height: 22,
      background: 'var(--color-border, #e5e7eb)',
      flexShrink: 0,
      margin: '0 4px',
      alignSelf: 'center',
    }} />
  );
}

// Icon-only button wrapper with fixed dimensions so it never grows or shrinks
function Btn(props: React.ComponentProps<typeof Button>) {
  return (
    <Button
      {...props}
      size="small"
      text
      style={{ width: 30, height: 30, padding: 0, flexShrink: 0, ...props.style }}
      tooltipOptions={{ position: 'bottom', ...props.tooltipOptions }}
    />
  );
}

export function DesignerToolbar({
  canvas,
  zoom,
  onZoomChange,
  onSave,
  onPreview,
  onPublish,
  onOpenData,
  saveStatus,
  templateName,
  templateVersion,
  canPublish,
  onShowShortcuts,
}: DesignerToolbarProps) {
  const t = useTranslations('reports.designer');
  const addMenuRef = useRef<Menu>(null);

  const { dispatch, canUndo, canRedo, currentPage, selectedElements, canvasState, activeZone, gridConfig } = canvas;
  const undoCount = (canvas as { past?: unknown[] }).past?.length ?? 0;
  const redoCount = (canvas as { future?: unknown[] }).future?.length ?? 0;

  const hasSelection = selectedElements.length > 0;
  const hasMulti    = selectedElements.length >= 2;
  const selectedIds = selectedElements.map((e) => e.id);
  const pageId      = currentPage?.id ?? '';
  // Route element additions to the active zone
  const targetPageId = activeZone === 'header' ? '__header__' : activeZone === 'footer' ? '__footer__' : pageId;

  const statusInfo = STATUS_DOT[saveStatus]!;

  const ELEMENT_TYPES: { label: string; type: ElementType; icon: string; defaultProps: Record<string, unknown>; w: number; h: number }[] = [
    { label: 'Texto',         type: 'text',        icon: 'pi pi-align-left',    defaultProps: { content: 'Texto nuevo' },                               w: 150, h: 30  },
    { label: 'Tabla',         type: 'table',       icon: 'pi pi-table',         defaultProps: { columns: [] },                                          w: 300, h: 150 },
    { label: 'Gráfico',       type: 'chart',       icon: 'pi pi-chart-bar',     defaultProps: { chartType: 'bar' },                                     w: 280, h: 200 },
    { label: 'Código QR',     type: 'qr',          icon: 'pi pi-qrcode',        defaultProps: { value: '[QR sin configurar]', errorCorrection: 'M' },   w: 80,  h: 80  },
    { label: 'Firma',         type: 'signature',   icon: 'pi pi-pen-to-square', defaultProps: { signerName: 'Firmante', signerRole: '' },                w: 180, h: 70  },
    { label: 'Nº de página',  type: 'page-number', icon: 'pi pi-hashtag',       defaultProps: { prefix: 'Página ', suffix: '' },                        w: 100, h: 20  },
    { label: 'Imagen',        type: 'image',       icon: 'pi pi-image',         defaultProps: { src: '', fit: 'contain' },                              w: 150, h: 100 },
    { label: 'Código barras', type: 'barcode',     icon: 'pi pi-barcode',       defaultProps: { value: '123456789', format: 'CODE128', showText: true }, w: 160, h: 60  },
    { label: 'Subreporte',    type: 'subreport',   icon: 'pi pi-file',          defaultProps: { templateId: '' },                                       w: 200, h: 100 },
    { label: 'Condicional',   type: 'conditional', icon: 'pi pi-code',          defaultProps: { condition: '', isGroup: false },                        w: 200, h: 80  },
  ];

  const addMenuItems: MenuItem[] = ELEMENT_TYPES.map((et) => ({
    label: et.label,
    icon: et.icon,
    disabled: !targetPageId,
    command: () => dispatch({
      type: 'ADD_ELEMENT',
      pageId: targetPageId,
      element: { id: crypto.randomUUID(), type: et.type, x: 72, y: 8, w: et.w, h: et.h, locked: false, visible: true, props: et.defaultProps },
    }),
  }));

  return (
    <div style={{
      height: 48,
      display: 'flex',
      alignItems: 'stretch',
      background: 'var(--color-surface, #fff)',
      borderBottom: '1px solid var(--color-border, #e5e7eb)',
      flexShrink: 0,
    }}>

      {/* ── Scrollable tool groups ───────────────────────────────────────── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        overflowX: 'auto',
        overflowY: 'hidden',
        flex: '1 1 0',
        minWidth: 0,
        padding: '0 8px',
        scrollbarWidth: 'thin',
        scrollbarColor: 'var(--color-border, #d1d5db) transparent',
      }}>

        {/* Breadcrumb + status */}
        <span style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', color: 'var(--color-text-primary)', flexShrink: 0, maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {templateName}
        </span>
        {templateVersion && (
          <span style={{ fontSize: 11, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap', flexShrink: 0 }}>
            &nbsp;/ {templateVersion}
          </span>
        )}
        <span style={{ flexShrink: 0, marginLeft: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
          {saveStatus === 'saving'
            ? <i className="pi pi-spin pi-spinner" style={{ fontSize: 10, color: statusInfo.color }} />
            : <span style={{ width: 8, height: 8, borderRadius: '50%', background: statusInfo.color, display: 'inline-block' }} />}
          <span style={{ fontSize: 11, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' }}>{statusInfo.label}</span>
        </span>

        <Sep />

        {/* Add element */}
        <Menu ref={addMenuRef} model={addMenuItems} popup style={{ fontSize: 13, minWidth: 175 }} />
        <Button
          icon="pi pi-plus"
          label="Añadir"
          size="small"
          text
          severity="secondary"
          tooltip="Añadir elemento"
          tooltipOptions={{ position: 'bottom' }}
          disabled={!pageId}
          onClick={(e) => addMenuRef.current?.toggle(e)}
          style={{ height: 30, fontSize: 12, flexShrink: 0, whiteSpace: 'nowrap', padding: '0 8px' }}
        />
        <Btn icon="pi pi-trash" severity="danger" tooltip="Eliminar (Delete)"
          disabled={!hasSelection}
          onClick={() => { if (!pageId) return; dispatch({ type: 'DELETE_ELEMENT', pageId, elementIds: selectedIds }); }}
        />

        <Sep />

        {/* Align H */}
        {(['left','center-h','right'] as const).map((al, i) => (
          <Btn key={al} icon={['pi pi-align-left','pi pi-align-center','pi pi-align-right'][i]}
            severity="secondary" tooltip={['Alinear izquierda','Centrar horizontal','Alinear derecha'][i]}
            disabled={!hasSelection}
            onClick={() => dispatch({ type: 'ALIGN_ELEMENTS', pageId, elementIds: selectedIds, alignment: al })}
          />
        ))}
        {/* Align V */}
        {(['top','center-v','bottom'] as const).map((al, i) => (
          <Btn key={al} icon={['pi pi-arrow-up','pi pi-minus','pi pi-arrow-down'][i]}
            severity="secondary" tooltip={['Alinear arriba','Centrar vertical','Alinear abajo'][i]}
            disabled={!hasSelection}
            onClick={() => dispatch({ type: 'ALIGN_ELEMENTS', pageId, elementIds: selectedIds, alignment: al })}
          />
        ))}

        <Sep />

        {/* Z-order */}
        {([
          ['pi pi-angle-double-up',   'Traer al frente',  'bring-to-front' ],
          ['pi pi-angle-up',          'Subir capa',       'bring-forward'  ],
          ['pi pi-angle-down',        'Bajar capa',       'send-backward'  ],
          ['pi pi-angle-double-down', 'Enviar al fondo',  'send-to-back'   ],
        ] as const).map(([icon, tip, dir]) => (
          <Btn key={dir} icon={icon} severity="secondary" tooltip={tip} disabled={!hasSelection}
            onClick={() => dispatch({ type: 'CHANGE_Z_ORDER', pageId, elementId: selectedIds[0]!, direction: dir })}
          />
        ))}

        <Sep />

        {/* Grid toggle */}
        <Btn
          icon="pi pi-th-large"
          severity="secondary"
          tooltip="Mostrar/ocultar cuadrícula"
          style={gridConfig.visible ? { color: 'var(--color-primary, #6366f1)' } : undefined}
          onClick={() => dispatch({ type: 'SET_GRID_CONFIG', config: { visible: !gridConfig.visible } })}
        />

        <Sep />

        {/* Header / Footer */}
        <Btn
          icon="pi pi-window-maximize"
          severity="secondary"
          tooltip="Encabezado compartido"
          style={canvasState.header?.enabled ? { color: '#6366f1' } : undefined}
          onClick={() => dispatch({ type: 'SET_ZONE', zone: 'header', enabled: !canvasState.header?.enabled })}
        />
        <Btn
          icon="pi pi-window-minimize"
          severity="secondary"
          tooltip="Pie de página compartido"
          style={canvasState.footer?.enabled ? { color: '#10b981' } : undefined}
          onClick={() => dispatch({ type: 'SET_ZONE', zone: 'footer', enabled: !canvasState.footer?.enabled })}
        />

        <Sep />

        {/* Page size + orientation */}
        <Dropdown
          value={currentPage?.size ?? 'A4'}
          options={PAGE_SIZE_OPTIONS}
          onChange={(e) => { if (pageId) dispatch({ type: 'SET_PAGE_SIZE', pageId, size: e.value as PageSize }); }}
          style={{ width: 88, flexShrink: 0, fontSize: 12, alignSelf: 'center' }}
          panelStyle={{ fontSize: 12 }}
          pt={{ input: { style: { padding: '4px 8px', fontSize: 12 } } }}
        />
        <Btn
          icon={currentPage?.orientation === 'landscape' ? 'pi pi-mobile-android' : 'pi pi-tablet'}
          severity="secondary" tooltip="Cambiar orientación"
          onClick={() => {
            if (!pageId || !currentPage) return;
            dispatch({ type: 'SET_ORIENTATION', pageId, orientation: (currentPage.orientation === 'landscape' ? 'portrait' : 'landscape') as PageOrientation });
          }}
        />

        <Sep />

        {/* Zoom */}
        <Btn icon="pi pi-search-minus" severity="secondary" tooltip="Zoom out (Ctrl+-)"
          onClick={() => onZoomChange(Math.max(MIN_ZOOM, zoom - 0.1))}
        />
        <span style={{ display: 'inline-flex', flexShrink: 0, width: 68, alignItems: 'center' }}>
          <InputNumber
            value={Math.round(zoom * 100)}
            onValueChange={(e) => onZoomChange(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (e.value ?? 100) / 100)))}
            suffix="%" min={25} max={400} step={10}
            style={{ width: '100%' }}
            inputStyle={{ textAlign: 'center', fontSize: 12, padding: '2px 0', height: 28, width: '100%' }}
          />
        </span>
        <Btn icon="pi pi-search-plus" severity="secondary" tooltip="Zoom in (Ctrl++)"
          onClick={() => onZoomChange(Math.min(MAX_ZOOM, zoom + 0.1))}
        />
        <Btn icon="pi pi-expand" severity="secondary" tooltip="Ajustar a página (Ctrl+0)"
          onClick={() => onZoomChange(0.85)}
        />

        <Sep />

        {/* Undo / Redo */}
        <span style={{ position: 'relative', flexShrink: 0, display: 'inline-flex' }}>
          <Btn icon="pi pi-undo" severity="secondary" tooltip="Deshacer (Ctrl+Z)"
            disabled={!canUndo} onClick={() => dispatch({ type: 'UNDO' })}
          />
          {undoCount > 0 && (
            <span style={{ position: 'absolute', top: 3, right: 3, fontSize: 8, background: '#6366f1', color: '#fff', borderRadius: 6, padding: '0 3px', lineHeight: '12px', pointerEvents: 'none', zIndex: 1 }}>
              {undoCount > 9 ? '9+' : undoCount}
            </span>
          )}
        </span>
        <span style={{ position: 'relative', flexShrink: 0, display: 'inline-flex' }}>
          <Btn icon="pi pi-replay" severity="secondary" tooltip="Rehacer (Ctrl+Y)"
            disabled={!canRedo} onClick={() => dispatch({ type: 'REDO' })}
          />
          {redoCount > 0 && (
            <span style={{ position: 'absolute', top: 3, right: 3, fontSize: 8, background: '#6366f1', color: '#fff', borderRadius: 6, padding: '0 3px', lineHeight: '12px', pointerEvents: 'none', zIndex: 1 }}>
              {redoCount > 9 ? '9+' : redoCount}
            </span>
          )}
        </span>

      </div>

      {/* ── Fixed right zone ─────────────────────────────────────────────── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        padding: '0 8px',
        flexShrink: 0,
        borderLeft: '1px solid var(--color-border, #e5e7eb)',
      }}>
        <Btn icon="pi pi-question" severity="secondary" tooltip="Atajos de teclado (?)"
          tooltipOptions={{ position: 'left' }}
          onClick={onShowShortcuts}
        />
        <Button
          icon="pi pi-database"
          size="small"
          outlined
          style={{ height: 30, width: 30, padding: 0, flexShrink: 0 }}
          tooltip="Datasources"
          tooltipOptions={{ position: 'left' }}
          onClick={onOpenData}
        />
        <Button
          icon="pi pi-eye"
          size="small"
          outlined
          style={{ height: 30, width: 30, padding: 0, flexShrink: 0 }}
          tooltip="Vista previa (Ctrl+P)"
          tooltipOptions={{ position: 'left' }}
          onClick={onPreview}
        />
        {canPublish && (
          <Button
            icon="pi pi-send"
            size="small"
            severity="success"
            style={{ height: 30, width: 30, padding: 0, flexShrink: 0 }}
            tooltip="Publicar plantilla"
            tooltipOptions={{ position: 'left' }}
            onClick={onPublish}
          />
        )}
        <Button
          icon="pi pi-save"
          size="small"
          style={{ height: 30, width: 30, padding: 0, flexShrink: 0 }}
          loading={saveStatus === 'saving'}
          tooltip="Guardar (Ctrl+S)"
          tooltipOptions={{ position: 'left' }}
          onClick={onSave}
        />
      </div>
    </div>
  );
}
