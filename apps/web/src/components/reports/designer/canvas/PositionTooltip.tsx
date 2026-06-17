'use client';
import React from 'react';

interface PositionTooltipProps {
  x: number; y: number;
  w: number; h: number;
  unit: 'pt' | 'mm' | 'cm' | 'in';
  visible: boolean;
  screenX: number; // position of the tooltip on screen (px)
  screenY: number;
}

const PT_FACTOR: Record<string, number> = { pt: 1, mm: 0.353, cm: 0.0353, in: 0.0139 };
const UNIT_LABEL: Record<string, string> = { pt: 'pt', mm: 'mm', cm: 'cm', in: 'in' };

function fmt(pt: number, unit: string): string {
  return (pt * (PT_FACTOR[unit] ?? 1)).toFixed(1);
}

export const PositionTooltip = React.memo(function PositionTooltip({
  x, y, w, h, unit, visible, screenX, screenY,
}: PositionTooltipProps) {
  const label = UNIT_LABEL[unit] ?? 'pt';
  return (
    <div
      className={`position-tooltip${visible ? '' : ' position-tooltip--hidden'}`}
      style={{
        position: 'fixed',
        left: screenX + 12,
        top: screenY - 36,
        background: 'var(--color-surface-overlay, rgba(0,0,0,0.75))',
        color: '#fff',
        fontSize: 11,
        padding: '3px 7px',
        borderRadius: 4,
        whiteSpace: 'nowrap',
        zIndex: 9999,
        pointerEvents: 'none',
      }}
    >
      X: {fmt(x, unit)}{label}  Y: {fmt(y, unit)}{label}  W: {fmt(w, unit)}{label}  H: {fmt(h, unit)}{label}
    </div>
  );
});
