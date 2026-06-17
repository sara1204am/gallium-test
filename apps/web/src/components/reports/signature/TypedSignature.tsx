'use client';

import { useEffect, useRef } from 'react';

interface TypedSignatureProps {
  /** The signer's name, owned by the parent (also used as `signerName` at sign time). */
  name: string;
  onChange: (dataUrl: string) => void;
}

/**
 * Type-a-signature preview. Renders the given name in a cursive font to an
 * offscreen canvas and emits a PNG data URL whenever it changes (empty string
 * when blank). Controlled by the parent (which owns the name input) so the typed
 * name and the `signerName` sent to the server stay in sync. Web-safe cursive
 * stack — no external font dependency.
 */
export function TypedSignature({ name, onChange }: TypedSignatureProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Keep the latest onChange in a ref so the effect runs on name changes only.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = 360;
    canvas.height = 120;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#111827';
    ctx.font = "48px 'Segoe Script','Brush Script MT', cursive";
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 12, 60);

    onChangeRef.current(name.trim() ? canvas.toDataURL('image/png') : '');
  }, [name]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: 360,
        height: 120,
        border: '1px solid var(--color-border)',
        borderRadius: 6,
        background: '#fff',
      }}
    />
  );
}
