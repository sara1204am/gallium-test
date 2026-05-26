'use client';

// Form Engine — TemplateCard atom.
//
// Faithful port of the prototype's `TemplateCard` (tmp/form_engine/src/workbench.jsx):
// a clickable card advertising a starter schema — icon tile, name, a category
// Pill + field count, a short description, and a row of preview field chips.
// Used on the Dashboard ("Start from a template") and the Workbench gallery in
// later rounds. Styling lives in `form-engine.css` (`.fe-template-card`).

import type { CSSProperties } from 'react';
import { Pill } from './Pill';

export interface FormTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  fieldCount: number;
  /** PrimeIcons class suffix (e.g. `user`, `briefcase`). */
  icon: string;
  /** Short list of example field labels rendered as chips. */
  preview: string[];
  /** Optional accent color override (hex). Defaults to the module accent. */
  color?: string;
}

export interface TemplateCardProps {
  template: FormTemplate;
  onPick?: (template: FormTemplate) => void;
  /** Max preview chips before collapsing into a "+N" chip. */
  maxPreview?: number;
}

export function TemplateCard({
  template,
  onPick,
  maxPreview = 5,
}: TemplateCardProps) {
  const shown = template.preview.slice(0, maxPreview);
  const overflow = template.preview.length - shown.length;

  // When a per-template color is supplied, theme the icon tile + hover ring to
  // it; otherwise the CSS falls back to the module accent.
  const styleVars = template.color
    ? ({
        '--fe-accent': template.color,
      } as CSSProperties)
    : undefined;

  return (
    /*
     * Template card stays as a native `<button>` — it carries a multi-row
     * card layout (icon + title + category pill + meta line + description
     * + chip strip). PR `Button`'s flex-row layout doesn't fit; the card
     * chrome (hover ring, layout grid) lives entirely in
     * `.fe-template-card` in form-engine.css. `aria-label` is not strictly
     * required because the visible title is the accessible name.
     */
    <button
      type="button"
      className="fe-template-card"
      style={styleVars}
      onClick={onPick ? () => onPick(template) : undefined}
    >
      <div className="fe-template-card-head">
        <span className="fe-template-card-icon">
          <i className={`pi pi-${template.icon}`} aria-hidden />
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="fe-template-card-title">{template.name}</span>
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              marginTop: 2,
            }}
          >
            <Pill tone="neutral">{template.category}</Pill>
            <span className="fe-template-card-desc">
              {template.fieldCount} fields
            </span>
          </span>
        </span>
      </div>
      <span
        className="fe-template-card-desc"
        style={{ lineHeight: 1.45, color: 'var(--fe-ink-2)' }}
      >
        {template.description}
      </span>
      <span
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 3,
          paddingTop: 6,
          borderTop: '1px dashed var(--fe-line)',
        }}
      >
        {shown.map((p) => (
          <span
            key={p}
            style={{
              padding: '2px 7px',
              fontSize: 10,
              background: 'var(--fe-surface-2)',
              borderRadius: 4,
              color: 'var(--fe-ink-3)',
            }}
          >
            {p}
          </span>
        ))}
        {overflow > 0 && (
          <span style={{ padding: '2px 7px', fontSize: 10, color: 'var(--fe-ink-4)' }}>
            +{overflow}
          </span>
        )}
      </span>
    </button>
  );
}
