'use client';
import type React from 'react';
import { useMemo, useRef, useState, useCallback, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
} from '@dnd-kit/core';
import type { CanvasState, CanvasElement, Datasource } from '@ga10/shared';
import type { CanvasAction, GridConfig, RulerConfig } from '@/hooks/useReportCanvas';
import { CanvasElementHost } from './CanvasElementHost';
import { CanvasContextMenu, type ContextMenuState } from './CanvasContextMenu';
import { CanvasRuler } from './CanvasRuler';
import { SmartGuides, calculateSmartGuides, type Guide } from './SmartGuides';
import { CanvasMinimap } from './CanvasMinimap';
import { PositionTooltip } from './PositionTooltip';
import { PageTabs } from './PageTabs';
import { ElementRenderer } from '../elements';
import './canvas-animations.css';

const PT_TO_PX = 1.333;
const PAGE_SIZES_PT: Record<string, [number, number]> = {
  A4:     [595, 842],
  A3:     [842, 1191],
  A5:     [420, 595],
  Letter: [612, 792],
  Legal:  [612, 1008],
};

function getPageDimensions(page: { size: string; orientation: string }): { w: number; h: number } {
  const [pw, ph] = PAGE_SIZES_PT[page.size] ?? [595, 842];
  return page.orientation === 'landscape' ? { w: ph!, h: pw! } : { w: pw!, h: ph! };
}

const RULER_THICKNESS = 20;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;

interface ReportCanvasProps {
  canvasState: CanvasState;
  dispatch: React.Dispatch<CanvasAction>;
  gridConfig: GridConfig;
  rulerConfig: RulerConfig;
  hoveredElementId: string | null;
  onHoverElement: (id: string | null) => void;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  activeZone: 'page' | 'header' | 'footer';
  onDropNewElement?: (element: CanvasElement, pageId: string) => void;
  clipboard?: CanvasElement[] | null;
  datasources?: Datasource[];
  /** When set, the canvas pans so this element is centered in the viewport
   *  (used after a click-add from the palette). */
  scrollToElementId?: string | null;
  /** Called once the scroll-to has been handled, so the parent can clear it. */
  onScrolledToElement?: () => void;
  /** "Pick an element" mode: dim the sheet; the next element click is picked. */
  picking?: boolean;
  /** Called with the id of the element clicked while picking. */
  onPicked?: (elementId: string) => void;
  /** Called when the user cancels picking (Escape / click on empty area). */
  onCancelPick?: () => void;
}

export function ReportCanvas({
  canvasState,
  dispatch,
  gridConfig,
  rulerConfig,
  hoveredElementId,
  onHoverElement,
  zoom,
  onZoomChange,
  activeZone,
  onDropNewElement,
  clipboard,
  datasources = [],
  scrollToElementId,
  onScrolledToElement,
  picking = false,
  onPicked,
  onCancelPick,
}: ReportCanvasProps) {
  const t = useTranslations('reports.designer.canvas');
  const containerRef = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState({ x: 40, y: 40 });
  const [isPanning, setIsPanning] = useState(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const panStart = useRef<{ mx: number; my: number; px: number; py: number } | null>(null);

  const [smartGuides, setSmartGuides] = useState<Guide[]>([]);
  const [tooltipState, setTooltipState] = useState<{ x: number; y: number; w: number; h: number; sx: number; sy: number; visible: boolean }>({ x: 0, y: 0, w: 0, h: 0, sx: 0, sy: 0, visible: false });
  const tooltipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [selectionRect, setSelectionRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const selStart = useRef<{ x: number; y: number } | null>(null);

  // Context menu
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const handleElementContextMenu = useCallback((e: React.MouseEvent, elementId: string, elPageId: string) => {
    e.preventDefault();
    const alreadySelected = canvasState.selectedElementIds.includes(elementId);
    if (!alreadySelected) {
      dispatch({ type: 'SET_SELECTION', elementIds: [elementId] });
    }
    const effectiveSelection = alreadySelected ? canvasState.selectedElementIds : [elementId];
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      context: effectiveSelection.length > 1 ? 'multiselect' : 'element',
      elementId,
    });
  }, [canvasState.selectedElementIds, dispatch]);

  // Drag-from-palette counter (avoids flicker on child enter/leave)
  const [dropZone, setDropZone] = useState<string | null>(null);
  const dropCounters = useRef<Record<string, number>>({});

  function makeDragHandlers(zoneId: string, targetPageId: string, dimW: number, dimH: number) {
    function onDragOver(e: React.DragEvent) {
      if (!e.dataTransfer.types.includes('application/report-element')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
    function onDragEnter(e: React.DragEvent) {
      if (!e.dataTransfer.types.includes('application/report-element')) return;
      e.preventDefault();
      dropCounters.current[zoneId] = (dropCounters.current[zoneId] ?? 0) + 1;
      setDropZone(zoneId);
    }
    function onDragLeave(e: React.DragEvent) {
      if (!e.dataTransfer.types.includes('application/report-element')) return;
      dropCounters.current[zoneId] = Math.max(0, (dropCounters.current[zoneId] ?? 0) - 1);
      if (dropCounters.current[zoneId] === 0) setDropZone(null);
    }
    function onDrop(e: React.DragEvent) {
      e.preventDefault();
      dropCounters.current[zoneId] = 0;
      setDropZone(null);
      if (!onDropNewElement) return;
      const raw = e.dataTransfer.getData('application/report-element');
      if (!raw) return;
      const data = JSON.parse(raw) as { type: string; defaultProps: Record<string, unknown>; defaultStyle?: CanvasElement['style']; w: number; h: number };
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      let ptX = (e.clientX - rect.left) / (PT_TO_PX * zoom) - data.w / 2;
      let ptY = (e.clientY - rect.top) / (PT_TO_PX * zoom) - data.h / 2;
      if (gridConfig.snap) {
        ptX = Math.round(ptX / gridConfig.size) * gridConfig.size;
        ptY = Math.round(ptY / gridConfig.size) * gridConfig.size;
      }
      ptX = Math.max(0, Math.min(ptX, dimW - data.w));
      ptY = Math.max(0, Math.min(ptY, dimH - data.h));
      onDropNewElement(
        { id: crypto.randomUUID(), type: data.type as CanvasElement['type'], x: ptX, y: ptY, w: data.w, h: data.h, locked: false, visible: true, props: data.defaultProps, ...(data.defaultStyle ? { style: data.defaultStyle } : {}) },
        targetPageId,
      );
    }
    return { onDragOver, onDragEnter, onDragLeave, onDrop };
  }

  const currentPage = canvasState.pages.find((p) => p.id === canvasState.selectedPageId) ?? canvasState.pages[0];
  // 1-based index of the page on screen, so a page-number element shows the real
  // page it sits on (e.g. "2 de 3"), not a hardcoded "1". Header/footer print on
  // every page, but the designer shows one at a time — use the visible page.
  const pageNumberIndex = Math.max(1, canvasState.pages.findIndex((p) => p.id === currentPage?.id) + 1);
  const totalPages = canvasState.pages.length;
  const pageDim = currentPage ? getPageDimensions(currentPage) : { w: 595, h: 842 };
  const pageWidthPx = pageDim.w * PT_TO_PX * zoom;
  const pageHeightPx = pageDim.h * PT_TO_PX * zoom;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor),
  );

  // Space+drag pan
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); setSpaceDown(true); }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); };
  }, []);

  // Ctrl+scroll → zoom; plain scroll → pan (same behavior as Figma/Sketch)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey) {
        const delta = e.deltaY > 0 ? -0.1 : 0.1;
        onZoomChange(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom + delta)));
      } else {
        setPan((prev) => ({
          x: prev.x - e.deltaX,
          y: prev.y - e.deltaY,
        }));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoom, onZoomChange]);

  // Scroll-to-element: after a click-add the palette signals the new element id;
  // pan the canvas so that element is centered in the viewport. Measured from the
  // real DOM rect so it's correct regardless of header/footer offsets and zoom.
  useEffect(() => {
    if (!scrollToElementId) return;
    const viewport = containerRef.current;
    if (!viewport) { onScrolledToElement?.(); return; }
    const raf = requestAnimationFrame(() => {
      const node = viewport.querySelector<HTMLElement>(`[data-element-id="${scrollToElementId}"]`);
      if (node) {
        const nodeRect = node.getBoundingClientRect();
        const vpRect = viewport.getBoundingClientRect();
        const nodeCenterX = nodeRect.left + nodeRect.width / 2 - vpRect.left;
        const nodeCenterY = nodeRect.top + nodeRect.height / 2 - vpRect.top;
        setPan((prev) => ({
          x: prev.x + (vpRect.width / 2 - nodeCenterX),
          y: prev.y + (vpRect.height / 2 - nodeCenterY),
        }));
      }
      onScrolledToElement?.();
    });
    return () => cancelAnimationFrame(raf);
  }, [scrollToElementId, onScrolledToElement]);

  const handleMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (spaceDown) {
      setIsPanning(true);
      panStart.current = { mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y };
      return;
    }
    // Start bounding box selection (click on empty canvas)
    if ((e.target as HTMLElement).closest('.canvas-element')) return;
    // Clicking empty space while picking cancels the pick (no bbox selection).
    if (picking) { onCancelPick?.(); return; }
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    selStart.current = { x: e.clientX - rect.left - pan.x, y: e.clientY - rect.top - pan.y };
    dispatch({ type: 'SET_SELECTION', elementIds: [] });
  }, [spaceDown, pan, dispatch, picking, onCancelPick]);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (isPanning && panStart.current) {
      setPan({
        x: panStart.current.px + (e.clientX - panStart.current.mx),
        y: panStart.current.py + (e.clientY - panStart.current.my),
      });
      return;
    }
    if (selStart.current) {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const cx = e.clientX - rect.left - pan.x;
      const cy = e.clientY - rect.top - pan.y;
      setSelectionRect({
        x: Math.min(selStart.current.x, cx),
        y: Math.min(selStart.current.y, cy),
        w: Math.abs(cx - selStart.current.x),
        h: Math.abs(cy - selStart.current.y),
      });
    }
  }, [isPanning, pan]);

  const handleMouseUp = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (isPanning) { setIsPanning(false); panStart.current = null; return; }
    if (selectionRect && selStart.current && currentPage) {
      // Convert px rect to pt and dispatch bounding-box selection
      const ptX = selectionRect.x / (PT_TO_PX * zoom);
      const ptY = selectionRect.y / (PT_TO_PX * zoom);
      const ptW = selectionRect.w / (PT_TO_PX * zoom);
      const ptH = selectionRect.h / (PT_TO_PX * zoom);
      if (ptW > 2 && ptH > 2) {
        dispatch({
          type: 'SET_BOUNDING_BOX_SELECTION',
          pageId: currentPage.id,
          x: ptX, y: ptY, w: ptW, h: ptH,
        });
      }
      setSelectionRect(null);
      selStart.current = null;
    }
  }, [isPanning, selectionRect, currentPage, zoom, dispatch]);

  const handleDragMove = useCallback((event: DragMoveEvent) => {
    const { active, delta } = event;
    const el = active.data.current?.element as CanvasElement | undefined;
    if (!el || !currentPage) return;
    const newX = el.x + delta.x / (PT_TO_PX * zoom);
    const newY = el.y + delta.y / (PT_TO_PX * zoom);
    const guides = gridConfig.snap ? [] : calculateSmartGuides(
      el.id, newX, newY, el.w, el.h,
      currentPage.elements.map((e) => ({ id: e.id, x: e.x, y: e.y, w: e.w, h: e.h, visible: e.visible, locked: e.locked })),
    );
    setSmartGuides(guides);

    if (tooltipTimer.current) clearTimeout(tooltipTimer.current);
    setTooltipState({ x: newX, y: newY, w: el.w, h: el.h, sx: 0, sy: 0, visible: true });
  }, [currentPage, zoom, gridConfig.snap]);

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, delta } = event;
    const el = active.data.current?.element as CanvasElement | undefined;
    const pageId = active.data.current?.pageId as string | undefined;
    if (!el || !pageId) return;

    let newX = el.x + delta.x / (PT_TO_PX * zoom);
    let newY = el.y + delta.y / (PT_TO_PX * zoom);
    if (gridConfig.snap) {
      newX = Math.round(newX / gridConfig.size) * gridConfig.size;
      newY = Math.round(newY / gridConfig.size) * gridConfig.size;
    }

    // A click (delta 0) or a drag that snaps back to the same cell is NOT a move.
    // Dispatching anyway pushes a no-op onto the undo stack AND clears the redo
    // stack, which makes Undo/Redo intermittently appear to "do nothing".
    if (newX !== el.x || newY !== el.y) {
      dispatch({ type: 'MOVE_ELEMENT', pageId, elementId: el.id, x: newX, y: newY });
    }
    setSmartGuides([]);
    tooltipTimer.current = setTimeout(() => setTooltipState((s) => ({ ...s, visible: false })), 500);
  }, [zoom, gridConfig, dispatch]);

  const handleSelect = useCallback((elementId: string, multi: boolean) => {
    // In "pick an element" mode, the next click resolves the pick (and ends it).
    if (picking) { onPicked?.(elementId); return; }
    const current = canvasState.selectedElementIds;
    if (multi) {
      const next = current.includes(elementId)
        ? current.filter((id) => id !== elementId)
        : [...current, elementId];
      dispatch({ type: 'SET_SELECTION', elementIds: next });
    } else {
      dispatch({ type: 'SET_SELECTION', elementIds: [elementId] });
    }
  }, [canvasState.selectedElementIds, dispatch, picking, onPicked]);

  // Cancel pick mode on Escape.
  useEffect(() => {
    if (!picking) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancelPick?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [picking, onCancelPick]);

  const viewportRef = containerRef;
  const headerZone = canvasState.header?.enabled ? canvasState.header : null;
  const footerZone = canvasState.footer?.enabled ? canvasState.footer : null;

  // Build mockData: keyed by datasource id → sampleData rows (or static data).
  // Memoized so editing/dragging one element doesn't rebuild this object and
  // re-render every element renderer (mockData is passed down to all of them).
  const mockData = useMemo(() => {
    const data: Record<string, unknown> = {};
    for (const ds of datasources) {
      const rows = ds.sampleData ?? (ds.type === 'static' ? ds.data : undefined);
      if (rows !== undefined) data[ds.id] = rows;
    }
    return data;
  }, [datasources]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, overflow: 'hidden', position: 'relative' }}>
      {/* Ruler corner + H ruler */}
      {rulerConfig.visible && (
        <div style={{ display: 'flex', flexShrink: 0, height: RULER_THICKNESS }}>
          <div style={{ width: RULER_THICKNESS, flexShrink: 0, background: 'var(--color-surface-secondary, #f3f4f6)', borderRight: '1px solid var(--color-border)', borderBottom: '1px solid var(--color-border)' }} />
          <CanvasRuler
            orientation="horizontal"
            length={Math.max(viewportRef.current?.clientWidth ?? 800, 800)}
            zoom={zoom}
            offset={pan.x + RULER_THICKNESS}
            unit={rulerConfig.unit}
            thickness={RULER_THICKNESS}
          />
        </div>
      )}

      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        {/* V ruler */}
        {rulerConfig.visible && (
          <CanvasRuler
            orientation="vertical"
            length={Math.max(viewportRef.current?.clientHeight ?? 600, 600)}
            zoom={zoom}
            offset={pan.y}
            unit={rulerConfig.unit}
            thickness={RULER_THICKNESS}
          />
        )}

        {/* Canvas viewport */}
        <div
          ref={containerRef}
          role="application"
          aria-label={t('editorAriaLabel')}
          style={{
            flex: 1,
            overflow: 'hidden',
            position: 'relative',
            background: 'var(--color-surface-secondary, #f3f4f6)',
            cursor: spaceDown ? (isPanning ? 'grabbing' : 'grab') : 'default',
            userSelect: 'none',
          }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => { setIsPanning(false); selStart.current = null; setSelectionRect(null); }}
        >
          <DndContext sensors={sensors} onDragMove={handleDragMove} onDragEnd={handleDragEnd}>
            {/* Canvas content */}
            <div
              style={{
                position: 'absolute',
                transform: `translate(${pan.x}px, ${pan.y}px)`,
                transformOrigin: '0 0',
              }}
            >
              {/* ── Header zone ─────────────────────────────────────────────── */}
              {headerZone && (() => {
                const hPx = headerZone.height * PT_TO_PX * zoom;
                const isActive = activeZone === 'header';
                const headerHandlers = makeDragHandlers('__header__', '__header__', pageDim.w, headerZone.height);
                return (
                  <div
                    {...headerHandlers}
                    style={{
                      width: pageWidthPx,
                      height: hPx,
                      position: 'relative',
                      background: dropZone === '__header__' ? 'rgba(59,130,246,0.08)' : isActive ? 'rgba(99,102,241,0.06)' : 'rgba(99,102,241,0.03)',
                      border: dropZone === '__header__'
                        ? '2px dashed var(--color-primary, #3b82f6)'
                        : `${isActive ? 2 : 1}px ${isActive ? 'solid' : 'dashed'} rgba(99,102,241,${isActive ? 0.5 : 0.25})`,
                      boxSizing: 'border-box',
                      marginBottom: 2,
                    }}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('.canvas-element')) return;
                      dispatch({ type: 'SET_ACTIVE_ZONE', zone: 'header' });
                      dispatch({ type: 'SET_SELECTION', elementIds: [] });
                    }}
                  >
                    <span style={{ position: 'absolute', top: 2, left: 4, fontSize: 9, color: 'rgba(99,102,241,0.7)', fontWeight: 700, letterSpacing: 1, pointerEvents: 'none', userSelect: 'none' }}>
                      {t('headerZoneLabel')}
                    </span>
                    {headerZone.elements.map((el) => (
                      el.visible && (
                        <CanvasElementHost
                          key={el.id}
                          element={el}
                          pageId="__header__"
                          zoom={zoom}
                          isSelected={canvasState.selectedElementIds.includes(el.id)}
                          isHovered={hoveredElementId === el.id}
                          dispatch={dispatch}
                          onSelect={handleSelect}
                          onHover={onHoverElement}
                          onTooltipMove={(x, y, w, h, sx, sy) => setTooltipState({ x, y, w, h, sx, sy, visible: true })}
                          onDragEnd={() => { tooltipTimer.current = setTimeout(() => setTooltipState((s) => ({ ...s, visible: false })), 500); }}
                          onContextMenu={handleElementContextMenu}
                          snapSize={gridConfig.snap ? gridConfig.size : 1}
                          pageDimensions={{ w: pageDim.w, h: headerZone.height }}
                        >
                          <ElementRenderer element={el} mode="design" mockData={mockData}
                            pageIndex={pageNumberIndex} totalPages={totalPages}
                            onUpdate={(patch) => dispatch({ type: 'UPDATE_ELEMENT', pageId: '__header__', elementId: el.id, patch })}
                          />
                        </CanvasElementHost>
                      )
                    ))}
                  </div>
                );
              })()}

              {/* ── Page surface ─────────────────────────────────────────────── */}
              {(() => {
                const pageHandlers = makeDragHandlers('__page__', currentPage?.id ?? '', pageDim.w, pageDim.h);
                return (
              <div
                {...pageHandlers}
                style={{
                  position: 'relative',
                  width: pageWidthPx,
                  height: pageHeightPx,
                  background: '#fff',
                  boxShadow: dropZone === '__page__'
                    ? '0 0 0 2px var(--color-primary, #3b82f6), 0 2px 16px rgba(0,0,0,0.1)'
                    : '0 2px 16px rgba(0,0,0,0.1)',
                  outline: dropZone === '__page__' ? '2px dashed var(--color-primary, #3b82f6)' : activeZone === 'page' ? 'none' : undefined,
                  outlineOffset: -2,
                  transition: 'outline 0.1s, box-shadow 0.1s',
                }}
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('.canvas-element')) return;
                  if (activeZone !== 'page') dispatch({ type: 'SET_ACTIVE_ZONE', zone: 'page' });
                }}
                onContextMenu={(e) => {
                  if ((e.target as HTMLElement).closest('.canvas-element')) return;
                  e.preventDefault();
                  dispatch({ type: 'SET_SELECTION', elementIds: [] });
                  setContextMenu({ x: e.clientX, y: e.clientY, context: 'empty' });
                }}
              >
                {/* Grid — inside the page surface so position:absolute,inset:0 fills it correctly */}
                {gridConfig.visible && (
                  <svg
                    aria-hidden="true"
                    style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible', zIndex: 0 }}
                    width={pageWidthPx}
                    height={pageHeightPx}
                  >
                    <defs>
                      <pattern id="grid" width={gridConfig.size * PT_TO_PX * zoom} height={gridConfig.size * PT_TO_PX * zoom} patternUnits="userSpaceOnUse">
                        <path
                          d={`M ${gridConfig.size * PT_TO_PX * zoom} 0 L 0 0 0 ${gridConfig.size * PT_TO_PX * zoom}`}
                          fill="none"
                          stroke="#e5e7eb"
                          strokeWidth={0.5}
                        />
                      </pattern>
                    </defs>
                    <rect width="100%" height="100%" fill="url(#grid)" />
                  </svg>
                )}

                {/* Margin Guides (Safe Area) */}
                {currentPage && currentPage.margins && (
                  <div
                    style={{
                      position: 'absolute',
                      top: currentPage.margins.top * PT_TO_PX * zoom,
                      right: currentPage.margins.right * PT_TO_PX * zoom,
                      bottom: currentPage.margins.bottom * PT_TO_PX * zoom,
                      left: currentPage.margins.left * PT_TO_PX * zoom,
                      border: '1px dashed rgba(59, 130, 246, 0.35)', // primary color dashed
                      pointerEvents: 'none',
                      zIndex: 0,
                    }}
                  />
                )}

                {/* Smart guides */}
                <SmartGuides guides={smartGuides} canvasWidth={pageWidthPx} canvasHeight={pageHeightPx} />

                {/* "Pick an element" dim overlay — covers the page so every element
                    reads as dimmed; the hovered element pops above it (see host).
                    pointerEvents:none so hover/click still reach the elements. */}
                {picking && (
                  <div style={{ position: 'absolute', inset: 0, background: 'rgba(17,24,39,0.45)', zIndex: 500, pointerEvents: 'none' }}>
                    <div style={{ position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)', background: 'var(--color-primary, #2563eb)', color: '#fff', fontSize: 11, fontWeight: 600, padding: '4px 12px', borderRadius: 999, whiteSpace: 'nowrap' }}>
                      <i className="pi pi-bullseye" style={{ fontSize: 11, marginRight: 5 }} />{t('pickHint')}
                    </div>
                  </div>
                )}

                {/* Elements */}
                {currentPage?.elements.map((el) => (
                  el.visible && (
                    <CanvasElementHost
                      key={el.id}
                      element={el}
                      pageId={currentPage.id}
                      zoom={zoom}
                      isSelected={canvasState.selectedElementIds.includes(el.id)}
                      isHovered={hoveredElementId === el.id}
                      picking={picking}
                      dispatch={dispatch}
                      onSelect={handleSelect}
                      onHover={onHoverElement}
                      onTooltipMove={(x, y, w, h, sx, sy) => setTooltipState({ x, y, w, h, sx, sy, visible: true })}
                      onDragEnd={() => {
                        tooltipTimer.current = setTimeout(() => setTooltipState((s) => ({ ...s, visible: false })), 500);
                      }}
                      onContextMenu={handleElementContextMenu}
                      snapSize={gridConfig.snap ? gridConfig.size : 1}
                      pageDimensions={pageDim}
                    >
                      <ElementRenderer element={el} mode="design" mockData={mockData}
                        pageIndex={pageNumberIndex} totalPages={totalPages}
                        onUpdate={(patch) => dispatch({ type: 'UPDATE_ELEMENT', pageId: currentPage.id, elementId: el.id, patch })}
                      />
                    </CanvasElementHost>
                  )
                ))}

                {/* Bounding box selection rect */}
                {selectionRect && selectionRect.w > 2 && selectionRect.h > 2 && (
                  <div
                    className="canvas-selection-rect"
                    style={{
                      left: selectionRect.x,
                      top: selectionRect.y,
                      width: selectionRect.w,
                      height: selectionRect.h,
                    }}
                  />
                )}

                {/* Drop target overlay hint */}
                {dropZone === '__page__' && (
                  <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
                    <div style={{ background: 'rgba(59,130,246,0.08)', border: '2px dashed var(--color-primary, #3b82f6)', borderRadius: 8, padding: '10px 18px', fontSize: 12, color: 'var(--color-primary, #3b82f6)', fontWeight: 600, backdropFilter: 'blur(2px)' }}>
                      {t('dropHere')}
                    </div>
                  </div>
                )}
              </div>
              );
              })()}

              {/* ── Footer zone ─────────────────────────────────────────────── */}
              {footerZone && (() => {
                const fPx = footerZone.height * PT_TO_PX * zoom;
                const isActive = activeZone === 'footer';
                const footerHandlers = makeDragHandlers('__footer__', '__footer__', pageDim.w, footerZone.height);
                return (
                  <div
                    {...footerHandlers}
                    style={{
                      width: pageWidthPx,
                      height: fPx,
                      position: 'relative',
                      background: dropZone === '__footer__' ? 'rgba(59,130,246,0.08)' : isActive ? 'rgba(16,185,129,0.06)' : 'rgba(16,185,129,0.03)',
                      border: dropZone === '__footer__'
                        ? '2px dashed var(--color-primary, #3b82f6)'
                        : `${isActive ? 2 : 1}px ${isActive ? 'solid' : 'dashed'} rgba(16,185,129,${isActive ? 0.5 : 0.25})`,
                      boxSizing: 'border-box',
                      marginTop: 2,
                    }}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('.canvas-element')) return;
                      dispatch({ type: 'SET_ACTIVE_ZONE', zone: 'footer' });
                      dispatch({ type: 'SET_SELECTION', elementIds: [] });
                    }}
                  >
                    <span style={{ position: 'absolute', bottom: 2, left: 4, fontSize: 9, color: 'rgba(16,185,129,0.7)', fontWeight: 700, letterSpacing: 1, pointerEvents: 'none', userSelect: 'none' }}>
                      {t('footerZoneLabel')}
                    </span>
                    {footerZone.elements.map((el) => (
                      el.visible && (
                        <CanvasElementHost
                          key={el.id}
                          element={el}
                          pageId="__footer__"
                          zoom={zoom}
                          isSelected={canvasState.selectedElementIds.includes(el.id)}
                          isHovered={hoveredElementId === el.id}
                          dispatch={dispatch}
                          onSelect={handleSelect}
                          onHover={onHoverElement}
                          onTooltipMove={(x, y, w, h, sx, sy) => setTooltipState({ x, y, w, h, sx, sy, visible: true })}
                          onDragEnd={() => { tooltipTimer.current = setTimeout(() => setTooltipState((s) => ({ ...s, visible: false })), 500); }}
                          snapSize={gridConfig.snap ? gridConfig.size : 1}
                          pageDimensions={{ w: pageDim.w, h: footerZone.height }}
                        >
                          <ElementRenderer element={el} mode="design" mockData={mockData}
                            pageIndex={pageNumberIndex} totalPages={totalPages}
                            onUpdate={(patch) => dispatch({ type: 'UPDATE_ELEMENT', pageId: '__footer__', elementId: el.id, patch })}
                          />
                        </CanvasElementHost>
                      )
                    ))}
                  </div>
                );
              })()}
            </div>
          </DndContext>

          {/* Minimap */}
          <CanvasMinimap
            pages={canvasState.pages}
            selectedPageId={canvasState.selectedPageId}
            viewportWidth={containerRef.current?.clientWidth ?? 800}
            viewportHeight={containerRef.current?.clientHeight ?? 600}
            panX={pan.x}
            panY={pan.y}
            zoom={zoom}
          />
        </div>
      </div>

      {/* Page tabs */}
      <PageTabs
        pages={canvasState.pages}
        selectedPageId={canvasState.selectedPageId}
        dispatch={dispatch}
      />

      {/* Position tooltip */}
      <PositionTooltip
        x={tooltipState.x} y={tooltipState.y}
        w={tooltipState.w} h={tooltipState.h}
        unit={rulerConfig.unit}
        visible={tooltipState.visible}
        screenX={tooltipState.sx}
        screenY={tooltipState.sy}
      />

      {/* Context menu */}
      <CanvasContextMenu
        state={contextMenu}
        onClose={() => setContextMenu(null)}
        pageId={currentPage?.id ?? ''}
        selectedElements={canvasState.selectedElementIds
          .map(id => currentPage?.elements.find(e => e.id === id))
          .filter((e): e is CanvasElement => e !== undefined)}
        clipboard={clipboard ?? null}
        dispatch={dispatch}
        gridConfig={gridConfig}
        zoom={zoom}
        onZoomChange={onZoomChange}
      />
    </div>
  );
}
