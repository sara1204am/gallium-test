'use client';

import { useEffect, useRef, useState } from 'react';

export const VIRTUAL_ROW_HEIGHT = 48;
const VIRTUAL_CONTAINER_HEIGHT = 560; // px, fixed height when virtual scroll is active
const OVERSCAN = 5;

export function useVirtualRows<R>(rows: R[], enabled: boolean, rowHeight: number = VIRTUAL_ROW_HEIGHT) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState(VIRTUAL_CONTAINER_HEIGHT);

  useEffect(() => {
    if (!enabled) return;
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      setScrollTop(el.scrollTop);
      setContainerHeight(el.clientHeight || VIRTUAL_CONTAINER_HEIGHT);
    };
    el.addEventListener('scroll', update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    update();
    return () => {
      el.removeEventListener('scroll', update);
      ro.disconnect();
    };
  }, [enabled]);

  if (!enabled) {
    return {
      containerRef,
      virtualRows: rows,
      paddingTop: 0,
      paddingBottom: 0,
      containerHeight: undefined as number | undefined,
    };
  }

  const startIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN);
  const visibleCount = Math.ceil(containerHeight / rowHeight);
  const endIdx = Math.min(rows.length, startIdx + visibleCount + OVERSCAN * 2);

  return {
    containerRef,
    virtualRows: rows.slice(startIdx, endIdx),
    paddingTop: startIdx * rowHeight,
    paddingBottom: (rows.length - endIdx) * rowHeight,
    containerHeight: VIRTUAL_CONTAINER_HEIGHT,
  };
}
