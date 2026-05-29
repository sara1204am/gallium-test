'use client';

import { InputText } from 'primereact/inputtext';
import { FieldLabel } from './FieldLabel';

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
}

export function ColorField({ label, value, onChange }: ColorFieldProps) {
  return (
    <label style={{ display: 'block', minWidth: 0 }}>
      <FieldLabel>{label}</FieldLabel>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', minWidth: 0 }}>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{ width: 34, height: 34, padding: 2, border: '1px solid var(--color-border)', borderRadius: 4, cursor: 'pointer', flexShrink: 0 }}
        />
        <InputText
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={9}
          style={{ width: '100%', minWidth: 0, fontFamily: 'ui-monospace, monospace' }}
        />
      </div>
    </label>
  );
}
