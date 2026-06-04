'use client';

import { Icon } from '../alerts/Icon';

// Segment — segmented control (`.g-segment`). Drives view-mode, density and
// AND/OR toggles. Options may be icon-only (toolbar) or text (AND/OR).
export interface SegmentOption<V extends string> {
  value: V;
  label?: string;
  icon?: string;
  iconOnly?: boolean;
  title?: string;
}

export interface SegmentProps<V extends string> {
  value: V;
  onChange?: (value: V) => void;
  options: SegmentOption<V>[];
  ariaLabel?: string;
}

export function Segment<V extends string>({ value, onChange, options, ariaLabel }: SegmentProps<V>) {
  return (
    <div className="g-segment" role="tablist" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          aria-label={o.iconOnly ? (o.title ?? o.label) : undefined}
          className={value === o.value ? 'active' : ''}
          title={o.title ?? o.label}
          onClick={() => onChange?.(o.value)}
        >
          {o.icon && <Icon name={o.icon} size={15} />}
          {!o.iconOnly && o.label}
        </button>
      ))}
    </div>
  );
}
