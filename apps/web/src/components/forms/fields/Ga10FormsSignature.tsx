'use client';

import { useEffect, useRef, useState } from 'react';
import { Controller } from 'react-hook-form';
import type { FieldComponentProps } from '../types';
import { fieldStyles } from '../field-styles';

export function Ga10FormsSignature({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue=""
      render={({ field: rhf }) => (
        <SignaturePad
          value={(rhf.value as string) ?? ''}
          onChange={rhf.onChange}
          disabled={disabled}
          invalid={invalid}
        />
      )}
    />
  );
}

interface PadProps {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  invalid?: boolean;
}

function SignaturePad({ value, onChange, disabled, invalid }: PadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasSignature, setHasSignature] = useState(value.length > 0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';

    function getPos(e: MouseEvent | TouchEvent) {
      const rect = canvas?.getBoundingClientRect();
      const left = rect?.left ?? 0;
      const top = rect?.top ?? 0;
      if ('touches' in e && e.touches[0]) {
        return { x: e.touches[0].clientX - left, y: e.touches[0].clientY - top };
      }
      const me = e as MouseEvent;
      return { x: me.clientX - left, y: me.clientY - top };
    }

    function start(e: MouseEvent | TouchEvent) {
      if (disabled) return;
      e.preventDefault();
      drawing.current = true;
      const { x, y } = getPos(e);
      ctx?.beginPath();
      ctx?.moveTo(x, y);
    }

    function move(e: MouseEvent | TouchEvent) {
      if (!drawing.current) return;
      e.preventDefault();
      const { x, y } = getPos(e);
      ctx?.lineTo(x, y);
      ctx?.stroke();
    }

    function end() {
      if (!drawing.current) return;
      drawing.current = false;
      setHasSignature(true);
      onChange(canvas?.toDataURL('image/png') ?? '');
    }

    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', move);
    canvas.addEventListener('mouseup', end);
    canvas.addEventListener('mouseleave', end);
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', end);

    return () => {
      canvas.removeEventListener('mousedown', start);
      canvas.removeEventListener('mousemove', move);
      canvas.removeEventListener('mouseup', end);
      canvas.removeEventListener('mouseleave', end);
      canvas.removeEventListener('touchstart', start);
      canvas.removeEventListener('touchmove', move);
      canvas.removeEventListener('touchend', end);
    };
  }, [onChange, disabled]);

  function clear() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
    onChange('');
  }

  return (
    <div style={fieldStyles.sigWrap}>
      <canvas
        ref={canvasRef}
        width={480}
        height={160}
        aria-invalid={invalid}
        style={{ ...fieldStyles.sigCanvas, ...(invalid ? fieldStyles.sigCanvasInvalid : {}) }}
      />
      {hasSignature && !disabled && (
        <button type="button" onClick={clear} style={fieldStyles.sigClear}>Clear</button>
      )}
    </div>
  );
}
