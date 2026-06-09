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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <canvas
        ref={canvasRef}
        style={{
          width,
          height,
          border: '1px solid var(--color-border)',
          borderRadius: 6,
          touchAction: 'none',
          background: '#fff',
        }}
      />
      <button
        type="button"
        onClick={() => {
          padRef.current?.clear();
          onChangeRef.current('');
        }}
        style={{ alignSelf: 'flex-start', fontSize: 12 }}
      >
        {t('clear')}
      </button>
    </div>
  );
}
