'use client';

import { Controller } from 'react-hook-form';
import { Slider, type SliderChangeEvent } from 'primereact/slider';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewText } from './view-helpers';

// Slider field (zn45 `slider`). `ui.range` makes it a `[min,max]` range slider;
// otherwise it stores a single number.
interface SliderUi {
  min?: number;
  max?: number;
  step?: number;
  range?: boolean;
}

function Component({ field, control, disabled }: FieldComponentProps) {
  const ui = (field.ui ?? {}) as SliderUi;
  const range = Boolean(ui.range);
  const min = ui.min ?? 0;
  const max = ui.max ?? 100;
  const fallback: number | [number, number] = range ? [min, max] : min;
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as number | [number, number]) ?? fallback}
      render={({ field: rhf }) => {
        const value = (rhf.value as number | [number, number] | undefined) ?? fallback;
        return (
          <div className="flex flex-col gap-2">
            <Slider
              value={value}
              onChange={(e: SliderChangeEvent) => rhf.onChange(e.value)}
              min={min}
              max={max}
              step={ui.step ?? 1}
              range={range}
              disabled={disabled}
            />
            <span className="text-sm" style={{ color: 'var(--text-muted)' }}>
              {Array.isArray(value) ? `${value[0]} – ${value[1]}` : String(value)}
            </span>
          </div>
        );
      }}
    />
  );
}

function View({ value }: ViewComponentProps) {
  return <ViewText value={Array.isArray(value) ? `${value[0]} – ${value[1]}` : value} />;
}

export const Ga10FormsSlider: FieldDefinition = { component: Component, viewComponent: View };
