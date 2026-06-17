'use client';

import { useEffect, useRef } from 'react';
import SignaturePad from 'signature_pad';
import { useTranslations } from 'next-intl';

interface SignaturePadCanvasProps {
  width?: number;
  height?: number;
  onChange: (dataUrl: string) => void;
}

/**
 * Draw-a-signature capture. Wraps `signature_pad` over a HiDPI-aware canvas and
 * emits a PNG data URL on each completed stroke (empty string when cleared).
 */
export function SignaturePadCanvas({ width = 360, height = 120, onChange }: SignaturePadCanvasProps) {
  const t = useTranslations('reports.signature');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const padRef = useRef<SignaturePad | null>(null);
  // Keep the latest onChange in a ref so the effect doesn't re-init (and wipe the
  // drawing) when the parent passes a non-memoized callback that changes every
  // render — common, since the parent stores the emitted dataUrl in state.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    canvas.getContext('2d')?.scale(ratio, ratio);

    const pad = new SignaturePad(canvas, { penColor: '#111827' });
    const onEnd = () => onChangeRef.current(pad.toDataURL('image/png'));
    pad.addEventListener('endStroke', onEnd);
    padRef.current = pad;

    return () => {
      pad.removeEventListener('endStroke', onEnd);
      pad.off();
      padRef.current = null;
    };
  }, [width, height]);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={() => {
            padRef.current?.clear();
            onChangeRef.current('');
          }}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[var(--color-muted)] transition hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)]"
        >
          <i className="pi pi-eraser text-xs" />
          {t('clear')}
        </button>
      </div>
      <canvas
        ref={canvasRef}
        className="rounded-lg border border-[var(--color-border)] bg-white"
        style={{ width, height, touchAction: 'none' }}
      />
    </div>
  );
}
