'use client';
import React from 'react';

export interface Guide {
  id: string;
  orientation: 'h' | 'v';
  position: number; // px on the canvas
}

interface SmartGuidesProps {
  guides: Guide[];
  canvasWidth: number;
  canvasHeight: number;
}

export const SmartGuides = React.memo(function SmartGuides({
  guides,
  canvasWidth,
  canvasHeight,
}: SmartGuidesProps) {
  return (
    <svg
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'visible',
        zIndex: 900,
      }}
      width={canvasWidth}
      height={canvasHeight}
    >
      {guides.map((g) => (
        <line
          key={g.id}
          className={`smart-guide smart-guide--visible`}
          x1={g.orientation === 'v' ? g.position : 0}
          y1={g.orientation === 'h' ? g.position : 0}
          x2={g.orientation === 'v' ? g.position : canvasWidth}
          y2={g.orientation === 'h' ? g.position : canvasHeight}
          stroke="var(--color-text-info, #3b82f6)"
          strokeWidth={1}
        />
      ))}
    </svg>
  );
});

// Calculate smart guides for the element being dragged
export function calculateSmartGuides(
  movingId: string,
  movingX: number,
  movingY: number,
  movingW: number,
  movingH: number,
  allElements: Array<{ id: string; x: number; y: number; w: number; h: number; visible: boolean; locked: boolean }>,
  threshold = 4,
): Guide[] {
  const guides: Guide[] = [];
  const candidates = allElements.filter((e) => e.id !== movingId && e.visible && !e.locked);

  const mRight  = movingX + movingW;
  const mCenterX = movingX + movingW / 2;
  const mBottom  = movingY + movingH;
  const mCenterY = movingY + movingH / 2;

  for (const el of candidates) {
    const eRight   = el.x + el.w;
    const eCenterX = el.x + el.w / 2;
    const eBottom  = el.y + el.h;
    const eCenterY = el.y + el.h / 2;

    const vChecks: [number, number][] = [
      [movingX, el.x], [movingX, eRight], [movingX, eCenterX],
      [mRight, el.x], [mRight, eRight], [mRight, eCenterX],
      [mCenterX, el.x], [mCenterX, eRight], [mCenterX, eCenterX],
    ];
    for (const [a, b] of vChecks) {
      if (Math.abs(a - b) < threshold) {
        guides.push({ id: `v-${b}`, orientation: 'v', position: b });
      }
    }

    const hChecks: [number, number][] = [
      [movingY, el.y], [movingY, eBottom], [movingY, eCenterY],
      [mBottom, el.y], [mBottom, eBottom], [mBottom, eCenterY],
      [mCenterY, el.y], [mCenterY, eBottom], [mCenterY, eCenterY],
    ];
    for (const [a, b] of hChecks) {
      if (Math.abs(a - b) < threshold) {
        guides.push({ id: `h-${b}`, orientation: 'h', position: b });
      }
    }
  }

  // Deduplicate
  const seen = new Set<string>();
  return guides.filter((g) => {
    if (seen.has(g.id)) return false;
    seen.add(g.id);
    return true;
  });
}
