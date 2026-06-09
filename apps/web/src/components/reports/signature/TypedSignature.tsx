'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

interface TypedSignatureProps {
  defaultName?: string;
  onChange: (dataUrl: string) => void;
}

/**
 * Type-a-signature capture. Renders the entered name in a cursive font to an
 * offscreen canvas and emits a PNG data URL whenever it changes (empty string
 * when blank). Uses a web-safe cursive stack — no external font dependency.
 */
export function TypedSignature({ defaultName = '', onChange }: TypedSignatureProps) {
  const t = useTranslations('reports.signature');
  const [name, setName] = useState(defaultName);
  const canvasRef = useRef<HTMLCanvasElement>(null);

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

    onChange(name.trim() ? canvas.toDataURL('image/png') : '');
  }, [name, onChange]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={t('typedPlaceholder')}
        style={{
          fontSize: 13,
          padding: '4px 8px',
          border: '1px solid var(--color-border)',
          borderRadius: 6,
        }}
      />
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
    </div>
  );
}
