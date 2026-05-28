'use client';
import React, { useRef, useEffect } from 'react';

const PT_TO_PX = 1.333;

const UNIT_TO_PT: Record<string, number> = {
  pt: 1,
  mm: 2.835,
  cm: 28.35,
  in: 72,
};

interface CanvasRulerProps {
  orientation: 'horizontal' | 'vertical';
  length: number;    // px
  zoom: number;      // e.g. 1.0 = 100%
  offset: number;    // pan offset in px
  unit: 'pt' | 'mm' | 'cm' | 'in';
  thickness?: number;
}

export const CanvasRuler = React.memo(function CanvasRuler({
  orientation,
  length,
  zoom,
  offset,
  unit,
  thickness = 20,
}: CanvasRulerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isH = orientation === 'horizontal';
    canvas.width  = isH ? length : thickness;
    canvas.height = isH ? thickness : length;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Background — Canvas 2D does not resolve CSS custom properties; use literals
    ctx.fillStyle = '#f3f4f6';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Border
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (isH) { ctx.moveTo(0, thickness); ctx.lineTo(length, thickness); }
    else      { ctx.moveTo(thickness, 0); ctx.lineTo(thickness, length); }
    ctx.stroke();

    // Tick marks
    const pxPerUnit = UNIT_TO_PT[unit]! * PT_TO_PX * zoom;
    const textColor = '#9ca3af';
    ctx.fillStyle = textColor;
    ctx.font = `10px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    const startUnit = Math.floor(-offset / pxPerUnit) - 1;
    const endUnit = Math.ceil((length - offset) / pxPerUnit) + 1;

    for (let u = startUnit; u <= endUnit; u++) {
      const px = u * pxPerUnit + offset;
      if (px < 0 || px > length) continue;

      const isMajor = u % 5 === 0;
      const tickLen = isMajor ? thickness * 0.6 : thickness * 0.3;

      ctx.strokeStyle = textColor;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      if (isH) {
        ctx.moveTo(px, thickness);
        ctx.lineTo(px, thickness - tickLen);
      } else {
        ctx.moveTo(thickness, px);
        ctx.lineTo(thickness - tickLen, px);
      }
      ctx.stroke();

      if (isMajor && pxPerUnit > 10) {
        if (isH) {
          ctx.fillText(String(u), px, 2);
        } else {
          ctx.save();
          ctx.translate(2, px);
          ctx.rotate(-Math.PI / 2);
          ctx.fillText(String(u), 0, 0);
          ctx.restore();
        }
      }
    }
  }, [orientation, length, zoom, offset, unit, thickness]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        display: 'block',
        imageRendering: 'pixelated',
      }}
    />
  );
});
