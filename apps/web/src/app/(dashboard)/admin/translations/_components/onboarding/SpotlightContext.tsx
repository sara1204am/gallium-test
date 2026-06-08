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
import { useTranslations } from 'next-intl';
import { SpotlightOverlay, type SpotlightSpec } from './SpotlightOverlay';
import {
  isOnboardingSuppressed,
  isSpotlightStepDone,
  markAllSpotlightStepsDone,
  markSpotlightStepDone,
} from './storage';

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

export interface SpotlightProviderProps {
  children: ReactNode;
}

export function SpotlightProvider({ children }: SpotlightProviderProps) {
  const t = useTranslations('translationManager.spotlight');

  // Step copy is resolved through next-intl so no string is hardcoded. The
  // `targetRect` is supplied at request time.
  const specs = useMemo<Record<SpotlightStep, Omit<SpotlightSpec, 'targetRect'>>>(
    () => ({
      1: { step: 1, title: t('step1Title'), body: t('step1Body') },
      2: { step: 2, title: t('step2Title'), body: t('step2Body') },
      3: { step: 3, title: t('step3Title'), body: t('step3Body') },
      4: { step: 4, title: t('step4Title'), body: t('step4Body') },
      5: { step: 5, title: t('step5Title'), body: t('step5Body') },
    }),
    [t],
  );

  const [active, setActive] = useState<{
    spec: SpotlightSpec;
  } | null>(null);
  const queueRef = useRef<Array<{ step: SpotlightStep; targetRef: RefObject<HTMLElement | null> }>>(
    [],
  );

  const flushQueue = useCallback(() => {
    if (active) return;
    // Master kill switch (P1-5): after a "Skip setup" (or a reload that follows
    // one) no tip may ever paint, even if something queued before the flag was
    // read. Drain the queue and bail.
    if (isOnboardingSuppressed()) {
      queueRef.current = [];
      return;
    }
    while (queueRef.current.length > 0) {
      const next = queueRef.current.shift();
      if (!next) break;
      if (isSpotlightStepDone(next.step)) continue;
      const rect = next.targetRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) continue;
      setActive({
        spec: {
          ...specs[next.step],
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
  }, [active, specs]);

  const requestSpotlight = useCallback(
    (step: SpotlightStep, targetRef: RefObject<HTMLElement | null>) => {
      // Short-circuit: a suppressed (or already-completed) step never queues.
      if (isOnboardingSuppressed()) return;
      if (isSpotlightStepDone(step)) return;
      queueRef.current.push({ step, targetRef });
      // Wait one tick to give the target element time to paint.
      requestAnimationFrame(() => flushQueue());
    },
    [flushQueue],
  );

  const onAcknowledge = useCallback(() => {
    if (!active) return;
    markSpotlightStepDone(active.spec.step);
    setActive(null);
    requestAnimationFrame(() => flushQueue());
  }, [active, flushQueue]);

  const dismissAll = useCallback(() => {
    markAllSpotlightStepsDone();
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
