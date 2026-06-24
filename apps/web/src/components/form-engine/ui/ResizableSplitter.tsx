'use client';

// Form Engine — ResizableSplitter.
//
// A small flexbox splitter (replaces the former PrimeReact `Splitter` wrapper).
// Each pane is `flex: <size> 1 0` so the panes ALWAYS grow to fill 100% of the
// container — there is no per-panel gutter subtraction, so resizing never leaves
// white-space gaps. Gutters are fixed-width drag handles that shift size between
// the two adjacent panes (clamped to each pane's `minSize`). Sizes (percentages)
// are persisted to `localStorage` per `storageKey` so the layout survives
// reloads.
//
// Public API is unchanged from the old wrapper: pass `<ResizableSplitter.Panel
// minSize={n}>` children, a `defaultSizes` array (one percentage per panel) and a
// `storageKey`.

import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';

const STORAGE_PREFIX = 'fe.splitter.';

/** Renormalize sizes to sum to exactly 100 (sanitizes defaults + persisted). */
function normalizeSizes(sizes: number[]): number[] {
  const safe = sizes.map((n) => (Number.isFinite(n) && n > 0 ? n : 0));
  const total = safe.reduce((acc, n) => acc + n, 0);
  if (total <= 0) {
    const even = 100 / safe.length;
    return safe.map(() => even);
  }
  return safe.map((n) => (n / total) * 100);
}

function readSizes(key: string, expected: number): number[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (
      Array.isArray(parsed) &&
      parsed.length === expected &&
      parsed.every((n) => typeof n === 'number' && Number.isFinite(n))
    ) {
      return normalizeSizes(parsed as number[]);
    }
  } catch {
    // Corrupt entry — fall back to defaults.
  }
  return null;
}

function writeSizes(key: string, sizes: number[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(sizes));
  } catch {
    // Storage full / disabled — non-fatal, the layout just won't persist.
  }
}

export interface SplitterPanelProps {
  /** Minimum size of this panel, as a percentage of the container. */
  minSize?: number;
  className?: string;
  children: ReactNode;
}

/** A marker component — the splitter reads its props; it never renders itself. */
export function SplitterPanel(_props: SplitterPanelProps): null {
  return null;
}

export interface ResizableSplitterProps {
  /** Stable id for this splitter's persisted sizes (namespaced under fe.splitter.*). */
  storageKey: string;
  /** Initial panel sizes as percentages; length must match the panel count. */
  defaultSizes: number[];
  layout?: 'horizontal' | 'vertical';
  gutterSize?: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

export function ResizableSplitter({
  storageKey,
  defaultSizes,
  layout = 'horizontal',
  gutterSize = 6,
  className,
  style,
  children,
}: ResizableSplitterProps) {
  const horizontal = layout === 'horizontal';
  const containerRef = useRef<HTMLDivElement>(null);

  // Extract the Panel children (props carry minSize + content).
  const panels = useMemo(() => {
    const out: { minSize: number; className?: string; content: ReactNode }[] = [];
    Children.forEach(children, (child) => {
      if (isValidElement(child) && child.type === SplitterPanel) {
        const p = child.props as SplitterPanelProps;
        out.push({ minSize: p.minSize ?? 0, className: p.className, content: p.children });
      }
    });
    return out;
  }, [children]);

  const [sizes, setSizes] = useState<number[]>(() => normalizeSizes(defaultSizes));

  useEffect(() => {
    const saved = readSizes(storageKey, defaultSizes.length);
    if (saved) setSizes(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, defaultSizes.length]);

  // ── Gutter drag ──────────────────────────────────────────────────────────────
  const drag = useRef<{
    index: number;
    startPos: number;
    startSizes: number[];
    extent: number;
  } | null>(null);

  const onGutterPointerDown = useCallback(
    (index: number) => (e: ReactPointerEvent<HTMLDivElement>) => {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const extent = horizontal ? rect.width : rect.height;
      if (extent <= 0) return;
      drag.current = {
        index,
        startPos: horizontal ? e.clientX : e.clientY,
        startSizes: sizes.slice(),
        extent,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
    },
    [horizontal, sizes],
  );

  const onGutterPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d) return;
      const pos = horizontal ? e.clientX : e.clientY;
      // Convert the px delta into a percentage of the container extent.
      const deltaPct = ((pos - d.startPos) / d.extent) * 100;
      const i = d.index;
      const prev = d.startSizes[i] ?? 0;
      const next = d.startSizes[i + 1] ?? 0;
      const prevMin = panels[i]?.minSize ?? 0;
      const nextMin = panels[i + 1]?.minSize ?? 0;
      // Clamp so neither adjacent pane drops below its minSize.
      const clamped = Math.max(
        prevMin - prev,
        Math.min(next - nextMin, deltaPct),
      );
      const updated = d.startSizes.slice();
      updated[i] = prev + clamped;
      updated[i + 1] = next - clamped;
      setSizes(updated);
    },
    [horizontal, panels],
  );

  const endDrag = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!drag.current) return;
      drag.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // capture may already be gone
      }
      setSizes((cur) => {
        const next = normalizeSizes(cur);
        writeSizes(storageKey, next);
        return next;
      });
    },
    [storageKey],
  );

  return (
    <div
      ref={containerRef}
      className={['fe-splitter', horizontal ? 'is-horizontal' : 'is-vertical', className]
        .filter(Boolean)
        .join(' ')}
      style={{
        display: 'flex',
        flexDirection: horizontal ? 'row' : 'column',
        ...style,
      }}
    >
      {panels.map((panel, i) => (
        <Fragment key={`p-${i}`}>
          <div
            className={['fe-splitter-panel', panel.className].filter(Boolean).join(' ')}
            style={{
              flex: `${sizes[i] ?? 0} 1 0`,
              [horizontal ? 'minWidth' : 'minHeight']: `${panel.minSize}%`,
              overflow: 'hidden',
              minHeight: 0,
              minWidth: 0,
            }}
          >
            {panel.content}
          </div>
          {i < panels.length - 1 && (
            // biome-ignore lint/a11y/noStaticElementInteractions: a drag gutter is a pointer-only affordance; arrow-key resize is a roadmap enhancement
            <div
              className="fe-splitter-gutter"
              style={{
                flex: `0 0 ${gutterSize}px`,
                cursor: horizontal ? 'col-resize' : 'row-resize',
                touchAction: 'none',
              }}
              onPointerDown={onGutterPointerDown(i)}
              onPointerMove={onGutterPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              aria-hidden
            />
          )}
        </Fragment>
      ))}
    </div>
  );
}

/** Re-export so callers use `<ResizableSplitter.Panel>` without a second import. */
ResizableSplitter.Panel = SplitterPanel;
