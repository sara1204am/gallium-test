'use client';

// Form Engine — ResizableSplitter (spec §6 / §11).
//
// Thin wrapper over PrimeReact's `Splitter` that persists panel sizes to
// localStorage so the Editor's 3-pane layout (Structure | Fields | Detail)
// survives reloads. Each instance is keyed by `storageKey`; the stored sizes
// (percentages) are read on mount and re-applied, and written back on every
// resize-end.
//
// Pass `<ResizableSplitter.Panel>` children (re-exported `SplitterPanel` from
// `primereact/splitter`). The `defaultSizes` array (one percentage per panel)
// seeds the layout on first run, before any saved state exists.

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Splitter,
  SplitterPanel,
  type SplitterResizeEndEvent,
} from 'primereact/splitter';

const STORAGE_PREFIX = 'fe.splitter.';

/**
 * Renormalize panel sizes so they sum to exactly 100. PrimeReact's `Splitter`
 * applies each `size` as a flex-basis percentage with no flex-grow, so any
 * array that doesn't sum to 100 (e.g. a stale localStorage entry left over from
 * a drag, where the gutter math drifts below 100) renders an unfilled dead band
 * in the layout. Normalizing on every read + resize-end keeps the three panes
 * filling the container and self-heals corrupt persisted values.
 */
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

export interface ResizableSplitterProps {
  /** Stable id for this splitter's persisted sizes (namespaced under fe.splitter.*). */
  storageKey: string;
  /** Initial panel sizes as percentages; length must match the panel count. */
  defaultSizes: number[];
  layout?: 'horizontal' | 'vertical';
  gutterSize?: number;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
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
  // Read saved sizes once on mount (after hydration) so SSR + client agree on
  // the default, then snap to the persisted layout. Defaults are normalized too
  // so callers can pass any ratio array and the panes always fill the container.
  const [sizes, setSizes] = useState<number[]>(() => normalizeSizes(defaultSizes));

  useEffect(() => {
    const saved = readSizes(storageKey, defaultSizes.length);
    if (saved) setSizes(saved);
    // Only re-read if the key or panel count changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, defaultSizes.length]);

  const handleResizeEnd = useCallback(
    (e: SplitterResizeEndEvent) => {
      const next = normalizeSizes(e.sizes);
      setSizes(next);
      writeSizes(storageKey, next);
    },
    [storageKey],
  );

  // Apply the current sizes to each panel via cloned children so the saved
  // layout is honored even on the initial render.
  const panels = useMemo(() => {
    const arr = Array.isArray(children) ? children : [children];
    return arr;
  }, [children]);

  return (
    <Splitter
      className={['fe-splitter', className].filter(Boolean).join(' ')}
      style={style}
      layout={layout}
      gutterSize={gutterSize}
      onResizeEnd={handleResizeEnd}
      // `key` forces a remount when sizes load from storage, applying the saved
      // percentages through each child panel's `size`.
      key={sizes.join('-')}
    >
      {panels.map((child, i) => {
        if (!isSplitterPanel(child)) return child;
        return (
          <SplitterPanel
            // Preserve any caller props, override `size` with the persisted value.
            {...child.props}
            // biome-ignore lint/suspicious/noArrayIndexKey: splitter panels are a fixed, ordered set — positional index is the canonical identity
            key={i}
            size={sizes[i] ?? child.props.size}
          />
        );
      })}
    </Splitter>
  );
}

/** Re-export so callers use `<ResizableSplitter.Panel>` without a second import. */
ResizableSplitter.Panel = SplitterPanel;

function isSplitterPanel(
  node: React.ReactNode,
): node is React.ReactElement<{ size?: number }> {
  return (
    typeof node === 'object' &&
    node != null &&
    'type' in node &&
    node.type === SplitterPanel
  );
}
