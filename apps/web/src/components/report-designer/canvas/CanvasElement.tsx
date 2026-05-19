'use client';

// Report Designer — one positioned element on the banded canvas.
//
// RD-1. An absolutely-positioned, selectable box inside a band. Dragging it
// (@dnd-kit) moves it within / across bands; the resize handle adjusts w/h.
// The element's visual is RD-2's <ElementHost> (placeholder until wired).

import { useCallback, useRef } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { useTranslations } from 'next-intl';
import type { BandKind, ColumnMeta, ReportCanvas, ReportElement } from '@ga10/shared';
import { ElementHost } from '../element-slots';

/** Drag payload an existing canvas element carries. */
export interface CanvasElementDragData {
  source: 'canvas';
  bandKind: BandKind;
  elementId: string;
}

interface CanvasElementProps {
  element: ReportElement;
  bandKind: BandKind;
  canvas: ReportCanvas;
  columnsBySource: Record<string, ColumnMeta[]>;
  selected: boolean;
  onSelect: (elementId: string) => void;
  onRemove: (elementId: string) => void;
  /** Commit a resize once the resize-drag ends. */
  onResize: (elementId: string, w: number, h: number) => void;
}

/**
 * A single element rendered on a band. The move-drag is a @dnd-kit draggable;
 * the resize is a plain pointer interaction on the bottom-right handle.
 */
export function CanvasElement({
  element,
  bandKind,
  canvas,
  columnsBySource,
  selected,
  onSelect,
  onRemove,
  onResize,
}: CanvasElementProps) {
  const t = useTranslations('reportDesigner.canvas');
  const dragData: CanvasElementDragData = {
    source: 'canvas',
    bandKind,
    elementId: element.id,
  };
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({ id: `el-${element.id}`, data: dragData });

  const resizing = useRef<{ startX: number; startY: number; w: number; h: number } | null>(
    null,
  );

  const onResizeMove = useCallback(
    (e: PointerEvent) => {
      const r = resizing.current;
      if (!r) return;
      const w = Math.max(24, r.w + (e.clientX - r.startX));
      const h = Math.max(16, r.h + (e.clientY - r.startY));
      onResize(element.id, w, h);
    },
    [element.id, onResize],
  );

  const onResizeEnd = useCallback(() => {
    resizing.current = null;
    window.removeEventListener('pointermove', onResizeMove);
    window.removeEventListener('pointerup', onResizeEnd);
  }, [onResizeMove]);

  const onResizeStart = useCallback(
    (e: React.PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      resizing.current = {
        startX: e.clientX,
        startY: e.clientY,
        w: element.w,
        h: element.h,
      };
      window.addEventListener('pointermove', onResizeMove);
      window.addEventListener('pointerup', onResizeEnd);
    },
    [element.w, element.h, onResizeMove, onResizeEnd],
  );

  const dx = transform?.x ?? 0;
  const dy = transform?.y ?? 0;

  return (
    <div
      ref={setNodeRef}
      data-testid={`canvas-element-${element.id}`}
      className="absolute box-border"
      style={{
        left: element.x,
        top: element.y,
        width: element.w,
        height: element.h,
        transform: `translate(${dx}px, ${dy}px)`,
        zIndex: selected ? 20 : 10,
        opacity: isDragging ? 0.6 : 1,
        outline: selected ? '2px solid var(--color-primary)' : 'none',
      }}
    >
      {/* The selection surface — a real button that also carries the @dnd-kit
          move-drag listeners. Hosts RD-2's renderer as non-interactive
          content. */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSelect(element.id);
        }}
        {...listeners}
        {...attributes}
        aria-pressed={selected}
        aria-label={t('elementLabel', { type: element.type })}
        className="h-full w-full cursor-move p-0"
      >
        <ElementHost
          element={element}
          canvas={canvas}
          columnsBySource={columnsBySource}
          selected={selected}
          mode="design"
        />
      </button>

      {selected && (
        <>
          <button
            type="button"
            aria-label={t('removeElement')}
            onClick={(e) => {
              e.stopPropagation();
              onRemove(element.id);
            }}
            className="absolute -end-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-bg)] text-[11px] leading-none text-[var(--color-danger)]"
          >
            <i className="pi pi-times" aria-hidden />
          </button>
          <div
            data-testid={`resize-handle-${element.id}`}
            onPointerDown={onResizeStart}
            className="absolute -end-1 -bottom-1 h-3 w-3 cursor-se-resize rounded-sm border border-[var(--color-primary)] bg-[var(--color-bg)]"
            aria-hidden
          />
        </>
      )}
    </div>
  );
}
