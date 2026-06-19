'use client';

import { FieldLabel } from './FieldLabel';

interface NumberFieldProps {
  label: string;
  hint?: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  suffix?: string;
}

/** Labelled numeric input used across the runtime-settings cards. */
export function NumberField({ label, hint, value, onChange, min, max, suffix }: NumberFieldProps) {
  return (
    <div style={{ marginBottom: 16 }}>
      <FieldLabel>{label}</FieldLabel>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input
          type="number"
          value={Number.isFinite(value) ? value : ''}
          min={min}
          max={max}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{
            width: 160,
            padding: '8px 10px',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius, 6px)',
            fontSize: 13,
            background: 'var(--color-bg, #fff)',
            color: 'var(--color-fg, inherit)',
          }}
        />
        {suffix ? <span style={{ color: 'var(--color-muted)', fontSize: 13 }}>{suffix}</span> : null}
      </div>
      {hint ? <p style={{ margin: '4px 0 0', color: 'var(--color-muted)', fontSize: 12 }}>{hint}</p> : null}
    </div>
  );
}
