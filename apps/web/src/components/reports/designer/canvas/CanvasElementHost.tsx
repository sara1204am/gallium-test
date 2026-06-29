'use client';
import React, { useState, useCallback, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { useDraggable } from '@dnd-kit/core';
import type { CanvasElement } from '@ga10/shared';
import type { CanvasAction } from '@/hooks/useReportCanvas';
import './canvas-animations.css';

const PT_TO_PX = 1.333;

const HANDLE_POSITIONS = [
  { id: 'nw', cursor: 'nw-resize', style: { top: -4, left: -4 },      labelKey: 'handleTopLeft' },
  { id: 'n',  cursor: 'n-resize',  style: { top: -4, left: '50%', transform: 'translateX(-50%)' }, labelKey: 'handleTop' },
  { id: 'ne', cursor: 'ne-resize', style: { top: -4, right: -4 },     labelKey: 'handleTopRight' },
  { id: 'e',  cursor: 'e-resize',  style: { top: '50%', right: -4, transform: 'translateY(-50%)' }, labelKey: 'handleRight' },
  { id: 'se', cursor: 'se-resize', style: { bottom: -4, right: -4 },  labelKey: 'handleBottomRight' },
  { id: 's',  cursor: 's-resize',  style: { bottom: -4, left: '50%', transform: 'translateX(-50%)' }, labelKey: 'handleBottom' },
  { id: 'sw', cursor: 'sw-resize', style: { bottom: -4, left: -4 },   labelKey: 'handleBottomLeft' },
  { id: 'w',  cursor: 'w-resize',  style: { top: '50%', left: -4, transform: 'translateY(-50%)' }, labelKey: 'handleLeft' },
] as const;

interface CanvasElementHostProps {
  element: CanvasElement;
  pageId: string;
  zoom: number;
  isSelected: boolean;
  isHovered: boolean;
  dispatch: React.Dispatch<CanvasAction>;
  onSelect: (elementId: string, multi: boolean) => void;
  onHover: (elementId: string | null) => void;
  onTooltipMove: (x: number, y: number, w: number, h: number, screenX: number, screenY: number) => void;
  onDragEnd: () => void;
  onContextMenu?: (e: React.MouseEvent, elementId: string, pageId: string) => void;
  snapSize: number;
  pageDimensions: { w: number; h: number }; // in pt
  /** "Pick an element" mode: this element pops above the dim overlay when hovered. */
  picking?: boolean;
  children: React.ReactNode;
}

function snapTo(value: number, size: number): number {
  return Math.round(value / size) * size;
}

export const CanvasElementHost = React.memo(function CanvasElementHost({
  element,
  pageId,
  zoom,
  isSelected,
  isHovered,
  dispatch,
  onSelect,
  onHover,
  onTooltipMove,
  onDragEnd,
  onContextMenu,
  snapSize,
  pageDimensions,
  picking = false,
  children,
}: CanvasElementHostProps) {
  const t = useTranslations('reports.designer.canvas');
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: element.id,
    disabled: element.locked,
    data: { pageId, element },
  });

  const isResizing = useRef(false);
  const resizeStartRef = useRef<{ handleId: string; startX: number; startY: number; origX: number; origY: number; origW: number; origH: number } | null>(null);
  const [resizeState, setResizeState] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  // Mirrors resizeState but readable from stale closures (onMouseUp is created once)
  const resizeCurrentRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);

  const px = (pt: number) => pt * PT_TO_PX * zoom;

  const currentX = resizeState?.x ?? element.x;
  const currentY = resizeState?.y ?? element.y;
  const currentW = resizeState?.w ?? element.w;
  const currentH = resizeState?.h ?? element.h;

  const translateX = transform ? snapTo(transform.x / (PT_TO_PX * zoom), snapSize) * PT_TO_PX * zoom : 0;
  const translateY = transform ? snapTo(transform.y / (PT_TO_PX * zoom), snapSize) * PT_TO_PX * zoom : 0;

  const handleResizeMouseDown = useCallback(
    (e: React.MouseEvent, handleId: string) => {
      if (element.locked) return;
      e.stopPropagation();
      e.preventDefault();
      isResizing.current = true;
      resizeStartRef.current = {
        handleId,
        startX: e.clientX,
        startY: e.clientY,
        origX: element.x,
        origY: element.y,
        origW: element.w,
        origH: element.h,
      };

      function onMouseMove(ev: MouseEvent) {
        if (!resizeStartRef.current) return;
        const { handleId: hid, startX, startY, origX, origY, origW, origH } = resizeStartRef.current;
        const dx = (ev.clientX - startX) / (PT_TO_PX * zoom);
        const dy = (ev.clientY - startY) / (PT_TO_PX * zoom);

        let nx = origX, ny = origY, nw = origW, nh = origH;
        if (hid.includes('e')) nw = Math.max(16, snapTo(origW + dx, snapSize));
        if (hid.includes('s')) nh = Math.max(16, snapTo(origH + dy, snapSize));
        if (hid.includes('w')) { nw = Math.max(16, snapTo(origW - dx, snapSize)); nx = origX + origW - nw; }
        if (hid.includes('n')) { nh = Math.max(16, snapTo(origH - dy, snapSize)); ny = origY + origH - nh; }

        const next = { x: nx, y: ny, w: nw, h: nh };
        resizeCurrentRef.current = next;
        setResizeState(next);
        onTooltipMove(nx, ny, nw, nh, ev.clientX, ev.clientY);
      }

      function onMouseUp() {
        const finalState = resizeCurrentRef.current;
        if (resizeStartRef.current && finalState) {
          dispatch({
            type: 'RESIZE_ELEMENT',
            pageId,
            elementId: element.id,
            x: finalState.x, y: finalState.y,
            w: finalState.w, h: finalState.h,
          });
        }
        resizeCurrentRef.current = null;
        setResizeState(null);
        isResizing.current = false;
        resizeStartRef.current = null;
        onDragEnd();
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      }

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [element, pageId, zoom, snapSize, dispatch, onDragEnd, onTooltipMove],
  );

  const overflow =
    currentX < 0 || currentY < 0 ||
    currentX + currentW > pageDimensions.w ||
    currentY + currentH > pageDimensions.h;

  return (
    // biome-ignore lint/a11y/useAriaPropsSupportedByRole: dnd-kit's {...attributes} sets role="button" at runtime, which supports aria-label
    <div
      ref={setNodeRef}
      data-element-id={element.id}
      className={[
        'canvas-element',
        isSelected ? 'canvas-element--selected' : '',
        element.locked ? 'canvas-element--locked' : '',
        overflow ? 'canvas-element--overflow' : '',
      ].filter(Boolean).join(' ')}
      style={{
        position: 'absolute',
        left: px(currentX),
        top: px(currentY),
        width: px(currentW),
        height: px(currentH),
        transform: isDragging ? `translate(${translateX}px, ${translateY}px)` : undefined,
        // While picking, the hovered element pops ABOVE the dim overlay (zIndex 500).
        zIndex: picking && isHovered ? 600 : isSelected ? 10 : 1,
        outline: picking && isHovered
          ? '2px solid var(--color-primary, #6366f1)'
          : isHovered && !isSelected ? '1px solid var(--color-primary, #6366f1)' : undefined,
        cursor: picking ? 'pointer' : undefined,
        boxSizing: 'border-box',
      }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(element.id, e.metaKey || e.ctrlKey || e.shiftKey);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onContextMenu?.(e, element.id, pageId);
      }}
      onMouseEnter={() => onHover(element.id)}
      onMouseLeave={() => onHover(null)}
      aria-label={t('elementAriaLabel', { type: element.type, name: String(element.props['name'] ?? element.id) })}
      {...(element.locked ? {} : { ...listeners, ...attributes })}
    >
      {/* Content */}
      <div className="canvas-element-content" style={{ width: '100%', height: '100%', overflow: 'hidden' }}>
        {children}
      </div>

      {/* Locked overlay */}
      {element.locked && (
        <div
          style={{
            position: 'absolute', inset: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'rgba(0,0,0,0.08)', zIndex: 2,
          }}
        >
          <i className="pi pi-lock" style={{ fontSize: 14, color: 'var(--color-text-secondary, #6b7280)', opacity: 0.7 }} />
        </div>
      )}

      {/* Type indicator */}
      {isSelected && (
        <div
          style={{
            position: 'absolute', top: -18, left: 0,
            background: 'var(--color-primary, #6366f1)',
            color: '#fff', fontSize: 10, padding: '1px 4px',
            borderRadius: '2px 2px 0 0', pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          <i className={`pi ${typeIcon(element.type)}`} style={{ fontSize: 10, marginRight: 3 }} />
          {element.type}
        </div>
      )}

      {/* Resize handles */}
      {isSelected && !element.locked && (
        <div className="canvas-handles" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          {HANDLE_POSITIONS.map((h) => (
            // biome-ignore lint/a11y/useAriaPropsSupportedByRole: decorative resize handle; aria-label aids tooling, no interactive role needed
            <div
              key={h.id}
              aria-label={t('resizeFrom', { handle: t(h.labelKey) })}
              onMouseDown={(e) => handleResizeMouseDown(e, h.id)}
              style={{
                position: 'absolute',
                width: 8, height: 8,
                background: '#fff',
                border: '1.5px solid var(--color-border-primary, #6366f1)',
                borderRadius: 2,
                cursor: h.cursor,
                pointerEvents: 'all',
                zIndex: 20,
                ...h.style,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
});

function typeIcon(type: string): string {
  const map: Record<string, string> = {
    text: 'pi-align-left', table: 'pi-table', chart: 'pi-chart-bar',
    qr: 'pi-qrcode', signature: 'pi-pen-to-square', 'page-number': 'pi-hashtag',
    image: 'pi-image', barcode: 'pi-barcode',
    conditional: 'pi-sitemap', shape: 'pi-stop',
  };
  return map[type] ?? 'pi-question';
}
