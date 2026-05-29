'use client';

/**
 * SpotlightContext (FR-UX-07) — coordinates the 5-step spotlight tour. Each
 * spotlight is identified by a stable numeric step (1..5) and persists its
 * "done" flag in `localStorage[ga10_tm_spotlight_<step>]`. Only one spotlight
 * is rendered at a time; sequential triggers queue.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { SpotlightOverlay, type SpotlightSpec } from './SpotlightOverlay';

export type SpotlightStep = 1 | 2 | 3 | 4 | 5;

interface SpotlightContextValue {
  /**
   * Request a spotlight for the given step using the element referenced by
   * `targetRef`. No-op if the step has already been completed or another
   * spotlight is currently active.
   */
  requestSpotlight: (step: SpotlightStep, targetRef: RefObject<HTMLElement | null>) => void;
  /** Mark every spotlight as completed (used by "Skip all"). */
  dismissAll: () => void;
}

const SpotlightContext = createContext<SpotlightContextValue | null>(null);

const KEY_PREFIX = 'ga10_tm_spotlight_';

const SPECS: Record<SpotlightStep, Omit<SpotlightSpec, 'targetRect'>> = {
  1: {
    step: 1,
    title: 'Publish to all users',
    body: 'This publishes your draft to all users. Nothing goes live until you click here.',
  },
  2: {
    step: 2,
    title: 'Safe to experiment',
    body: 'All changes are drafts. Safe to experiment.',
  },
  3: {
    step: 3,
    title: 'Find missing translations',
    body: 'Use this to find keys that haven’t been translated yet.',
  },
  4: {
    step: 4,
    title: 'AI auto-translate',
    body: 'Click to auto-translate this field using AI. You can edit before saving.',
  },
  5: {
    step: 5,
    title: 'Analyze repeated strings',
    body: 'Run this periodically to find repeated strings.',
  },
};

function isDone(step: SpotlightStep): boolean {
  if (typeof window === 'undefined') return true;
  return window.localStorage.getItem(KEY_PREFIX + step) === 'true';
}

function markDone(step: SpotlightStep): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(KEY_PREFIX + step, 'true');
}

export interface SpotlightProviderProps {
  children: ReactNode;
}

export function SpotlightProvider({ children }: SpotlightProviderProps) {
  const [active, setActive] = useState<{
    spec: SpotlightSpec;
  } | null>(null);
  const queueRef = useRef<Array<{ step: SpotlightStep; targetRef: RefObject<HTMLElement | null> }>>(
    [],
  );

  const flushQueue = useCallback(() => {
    if (active) return;
    while (queueRef.current.length > 0) {
      const next = queueRef.current.shift();
      if (!next) break;
      if (isDone(next.step)) continue;
      const rect = next.targetRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) continue;
      setActive({
        spec: {
          ...SPECS[next.step],
          targetRect: {
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
          },
        },
      });
      return;
    }
  }, [active]);

  const requestSpotlight = useCallback(
    (step: SpotlightStep, targetRef: RefObject<HTMLElement | null>) => {
      if (isDone(step)) return;
      queueRef.current.push({ step, targetRef });
      // Wait one tick to give the target element time to paint.
      requestAnimationFrame(() => flushQueue());
    },
    [flushQueue],
  );

  const onAcknowledge = useCallback(() => {
    if (!active) return;
    markDone(active.spec.step as SpotlightStep);
    setActive(null);
    requestAnimationFrame(() => flushQueue());
  }, [active, flushQueue]);

  const dismissAll = useCallback(() => {
    if (typeof window === 'undefined') return;
    for (const s of [1, 2, 3, 4, 5] as const) markDone(s);
    queueRef.current = [];
    setActive(null);
  }, []);

  useEffect(() => {
    if (!active) return;
    const onResize = () => {
      // If user resizes during overlay, dismiss to avoid mis-aligned hole.
      setActive(null);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [active]);

  const value = useMemo<SpotlightContextValue>(
    () => ({ requestSpotlight, dismissAll }),
    [requestSpotlight, dismissAll],
  );

  return (
    <SpotlightContext.Provider value={value}>
      {children}
      {active && <SpotlightOverlay spec={active.spec} onAcknowledge={onAcknowledge} onSkipAll={dismissAll} />}
    </SpotlightContext.Provider>
  );
}

export function useSpotlight(): SpotlightContextValue {
  const ctx = useContext(SpotlightContext);
  if (!ctx) {
    // Fallback no-op so consumer components can mount outside the provider
    // (e.g. tests, isolated stories).
    return {
      requestSpotlight: () => undefined,
      dismissAll: () => undefined,
    };
  }
  return ctx;
}
