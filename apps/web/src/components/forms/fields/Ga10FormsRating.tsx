'use client';

// REQ-35: rating field with three UI variants — stars (1-5), NPS (0-10), and
// slider (0-100). Variant is picked from `field.ui.variant`. The stored value
// is always a plain number so scoring (REQ-35) and analytics (REQ-19) can
// aggregate without per-variant special-casing.

import { Controller } from 'react-hook-form';
import { Rating } from 'primereact/rating';
import { Slider } from 'primereact/slider';
import { SelectButton } from 'primereact/selectbutton';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewText } from './view-helpers';

type Variant = 'stars' | 'nps' | 'slider';

function readVariant(field: { ui?: Record<string, unknown> }): Variant {
  const v = field.ui?.variant;
  if (v === 'nps' || v === 'slider') return v;
  return 'stars';
}

function Component({ field, control, disabled }: FieldComponentProps) {
  const variant = readVariant(field);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as number | undefined) ?? null}
      render={({ field: rhf }) => {
        const value = (rhf.value as number | null) ?? null;
        if (variant === 'nps') {
          const npsOptions = Array.from({ length: 11 }, (_, i) => ({ label: String(i), value: i }));
          return (
            <SelectButton
              value={value}
              options={npsOptions}
              onChange={(e) => rhf.onChange(e.value)}
              disabled={disabled}
            />
          );
        }
        if (variant === 'slider') {
          return (
            <div className="flex align-items-center gap-3">
              <Slider
                value={value ?? 0}
                onChange={(e) => rhf.onChange(typeof e.value === 'number' ? e.value : 0)}
                min={0}
                max={100}
                step={1}
                disabled={disabled}
                style={{ flex: 1 }}
              />
              <span style={{ minWidth: 36, textAlign: 'right' }}>{value ?? 0}</span>
            </div>
          );
        }
        return (
          <Rating
            value={value ?? 0}
            onChange={(e) => rhf.onChange(e.value ?? 0)}
            stars={5}
            cancel
            disabled={disabled}
          />
        );
      }}
    />
  );
}

function View({ value }: ViewComponentProps) {
  if (value == null || value === '') return <ViewText value={value} />;
  const n = typeof value === 'number' ? value : Number(value);
  return <ViewText value={Number.isFinite(n) ? String(n) : String(value)} />;
}

export const Ga10FormsRating: FieldDefinition = { component: Component, viewComponent: View };
