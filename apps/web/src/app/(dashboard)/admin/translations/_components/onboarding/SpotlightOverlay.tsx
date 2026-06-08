'use client';

/**
 * SpotlightOverlay — full-screen scrim that highlights a single rectangle
 * (the spotlight target) via a giant inset box-shadow. The tooltip card sits
 * below the target (or above if there's no space).
 *
 * a11y (P1-5 / accessibility findings):
 *   - The tooltip is the modal surface; focus moves into it on mount and is
 *     restored to the prior trigger on unmount.
 *   - Tab is trapped between the two actions ("Skip all" / "Got it").
 *   - Escape is bound on the CAPTURE phase so the overlay wins over the
 *     flashcard's bubble-phase shortcut handler and only closes the topmost
 *     layer (the spotlight) — never the underlying flashcard.
 *
 * No new dependencies. Only renders when `spec` is provided.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

export interface SpotlightSpec {
  step: number;
  title: string;
  body: string;
  targetRect: { top: number; left: number; width: number; height: number };
}

export interface SpotlightOverlayProps {
  spec: SpotlightSpec;
  onAcknowledge: () => void;
  onSkipAll: () => void;
}

const PADDING = 6;
const TOOLTIP_W = 280;
const TOOLTIP_GAP = 10;
const SCRIM = 'rgba(13,21,37,0.4)';

export function SpotlightOverlay({ spec, onAcknowledge, onSkipAll }: SpotlightOverlayProps) {
  const t = useTranslations('translationManager.spotlight');
  const ackRef = useRef<HTMLButtonElement | null>(null);
  const skipRef = useRef<HTMLButtonElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const [vp, setVp] = useState({
    w: typeof window === 'undefined' ? 0 : window.innerWidth,
    h: typeof window === 'undefined' ? 0 : window.innerHeight,
  });

  useEffect(() => {
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Capture-phase key handling so this overlay owns Escape/Tab over the
  // flashcard's bubble-phase shortcuts, and focus management.
  useEffect(() => {
    restoreFocusRef.current = (document.activeElement as HTMLElement | null) ?? null;
    requestAnimationFrame(() => ackRef.current?.focus());

    const onKeyDownCapture = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onAcknowledge();
        return;
      }
      if (e.key === 'Tab') {
        const focusables = [skipRef.current, ackRef.current].filter(
          (el): el is HTMLButtonElement => Boolean(el),
        );
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!first || !last) return;
        const activeEl = document.activeElement;
        if (e.shiftKey && activeEl === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && activeEl === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDownCapture, true);
    return () => {
      document.removeEventListener('keydown', onKeyDownCapture, true);
      restoreFocusRef.current?.focus?.();
    };
  }, [onAcknowledge]);

  const rect = spec.targetRect;
  const holeTop = Math.max(0, rect.top - PADDING);
  const holeLeft = Math.max(0, rect.left - PADDING);
  const holeWidth = rect.width + PADDING * 2;
  const holeHeight = rect.height + PADDING * 2;

  // Position tooltip below the target if there's room; otherwise above.
  const spaceBelow = vp.h - (rect.top + rect.height);
  const spaceAbove = rect.top;
  const placeBelow = spaceBelow >= 160 || spaceBelow >= spaceAbove;
  const tooltipTop = placeBelow
    ? rect.top + rect.height + TOOLTIP_GAP
    : Math.max(8, rect.top - 160 - TOOLTIP_GAP);
  const idealLeft = rect.left + rect.width / 2 - TOOLTIP_W / 2;
  const tooltipLeft = Math.max(8, Math.min(vp.w - TOOLTIP_W - 8, idealLeft));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={spec.title}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9000,
        pointerEvents: 'none',
        fontFamily: 'var(--tm-font)',
      }}
    >
      {/* Hole frame — a transparent box sized to the target, with a giant
          outset shadow that paints the scrim everywhere else. */}
      <div
        aria-hidden
        style={{
          position: 'absolute',
          top: holeTop,
          left: holeLeft,
          width: holeWidth,
          height: holeHeight,
          borderRadius: 8,
          boxShadow: `0 0 0 9999px ${SCRIM}`,
          pointerEvents: 'auto',
        }}
        onClick={onAcknowledge}
      />
      <div
        role="tooltip"
        style={{
          position: 'absolute',
          top: tooltipTop,
          left: tooltipLeft,
          width: TOOLTIP_W,
          background: '#fff',
          border: '1px solid var(--tm-border)',
          borderRadius: 10,
          boxShadow: '0 12px 32px rgba(13,21,37,0.18)',
          padding: 14,
          pointerEvents: 'auto',
        }}
      >
        <div
          style={{
            fontSize: 10,
            fontWeight: 700,
            color: 'var(--tm-text-3)',
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            marginBottom: 4,
          }}
        >
          {t('tipCounter', { step: spec.step, total: 5 })}
        </div>
        <div
          style={{
            fontSize: 14,
            fontWeight: 700,
            color: 'var(--tm-text)',
            marginBottom: 4,
          }}
        >
          {spec.title}
        </div>
        <div style={{ fontSize: 12, color: 'var(--tm-text-2)', lineHeight: 1.45 }}>{spec.body}</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
          <button
            ref={skipRef}
            type="button"
            onClick={onSkipAll}
            style={{
              border: 'none',
              background: 'none',
              fontSize: 11,
              color: 'var(--tm-text-3)',
              cursor: 'pointer',
              padding: 0,
              fontFamily: 'inherit',
            }}
          >
            {t('skipAll')}
          </button>
          <button
            ref={ackRef}
            type="button"
            onClick={onAcknowledge}
            style={{
              background: 'var(--tm-accent)',
              color: '#fff',
              fontSize: 12,
              fontWeight: 600,
              padding: '5px 11px',
              borderRadius: 6,
              border: 'none',
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            {t('gotIt')}
          </button>
        </div>
      </div>
    </div>
  );
}
