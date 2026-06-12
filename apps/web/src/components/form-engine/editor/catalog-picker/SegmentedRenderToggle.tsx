'use client';

import { SelectButton } from 'primereact/selectbutton';
import type { RenderAs } from './types';

// Compact segmented control — uses PrimeReact `SelectButton` for keyboard,
// focus-ring and `role="group"` + `role="button"` semantics. The pill chrome
// lives in `form-engine.css` under the shared `.fe-segmented` rule (with a
// `.fe-ed-cp-segmented` alias retained for placement inside the picker's
// detail-section head).
export function SegmentedRenderToggle({
  value,
  onChange,
  labels,
  ariaLabel,
}: {
  value: RenderAs;
  onChange: (next: RenderAs) => void;
  labels: { select: string; multiselect: string; radio: string };
  ariaLabel: string;
}) {
  const options: Array<{ value: RenderAs; label: string }> = [
    { value: 'select', label: labels.select },
    { value: 'multiselect', label: labels.multiselect },
    { value: 'radio', label: labels.radio },
  ];
  return (
    <SelectButton
      value={value}
      options={options}
      onChange={(e) => {
        // `SelectButton` allows nullable values on unselect — block that and
        // keep the previous render mode so the preview always has a target.
        if (e.value) onChange(e.value as RenderAs);
      }}
      allowEmpty={false}
      aria-label={ariaLabel}
      className="fe-segmented fe-ed-cp-segmented"
    />
  );
}
