'use client';
import React, { useRef, useEffect } from 'react';
import type { CanvasPage } from '@ga10/shared';

const PT_TO_PX = 1.333;

interface CanvasMinimapProps {
  pages: CanvasPage[];
  selectedPageId: string | null;
  viewportWidth: number;
  viewportHeight: number;
  panX: number;
  panY: number;
  zoom: number;
}

const MINIMAP_W = 120;
const MINIMAP_H = 90;

export const CanvasMinimap = React.memo(function CanvasMinimap({
  pages,
  selectedPageId,
  viewportWidth,
  viewportHeight,
  panX,
  panY,
  zoom,
}: CanvasMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = MINIMAP_W;
    canvas.height = MINIMAP_H;

    ctx.clearRect(0, 0, MINIMAP_W, MINIMAP_H);
    ctx.fillStyle = 'var(--color-surface-secondary, #f3f4f6)';
    ctx.fillRect(0, 0, MINIMAP_W, MINIMAP_H);

    const page = pages.find((p) => p.id === selectedPageId) ?? pages[0];
    if (!page) return;

    // Page dimensions in px at zoom=1
    const pageW = 595 * PT_TO_PX; // A4 width in pt * PT_TO_PX
    const pageH = 842 * PT_TO_PX;

    const scaleX = MINIMAP_W / pageW;
    const scaleY = MINIMAP_H / pageH;
    const scale = Math.min(scaleX, scaleY) * 0.85;
    const offsetX = (MINIMAP_W - pageW * scale) / 2;
    const offsetY = (MINIMAP_H - pageH * scale) / 2;

    // Draw page background
    ctx.fillStyle = '#fff';
    ctx.fillRect(offsetX, offsetY, pageW * scale, pageH * scale);
    ctx.strokeStyle = 'var(--color-border, #e5e7eb)';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(offsetX, offsetY, pageW * scale, pageH * scale);

    // Draw elements
    ctx.fillStyle = 'var(--color-primary, #6366f1)';
    ctx.globalAlpha = 0.3;
    for (const el of page.elements) {
      if (!el.visible) continue;
      ctx.fillRect(
        offsetX + el.x * PT_TO_PX * scale,
        offsetY + el.y * PT_TO_PX * scale,
        el.w * PT_TO_PX * scale,
        el.h * PT_TO_PX * scale,
      );
    }
    ctx.globalAlpha = 1;

    // Draw viewport indicator
    const vpX = -panX / zoom;
    const vpY = -panY / zoom;
    const vpW = viewportWidth / zoom;
    const vpH = viewportHeight / zoom;

    ctx.strokeStyle = 'var(--color-primary, #6366f1)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(
      offsetX + vpX * scale,
      offsetY + vpY * scale,
      vpW * scale,
      vpH * scale,
    );
  }, [pages, selectedPageId, panX, panY, zoom, viewportWidth, viewportHeight]);

  return (
    <div
      style={{
        position: 'absolute',
        bottom: 44,
        right: 8,
        background: 'var(--color-surface, #fff)',
        border: '1px solid var(--color-border, #e5e7eb)',
        borderRadius: 6,
        overflow: 'hidden',
        boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
        zIndex: 50,
      }}
    >
      <canvas ref={canvasRef} width={MINIMAP_W} height={MINIMAP_H} style={{ display: 'block' }} />
    </div>
  );
});
