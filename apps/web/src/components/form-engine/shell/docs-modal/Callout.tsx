'use client';

// Form Engine — DocsModal callout block.

import type { ReactNode } from 'react';

interface CalloutProps {
  /** Visual tone: tip (accent), note (info), see-also (neutral). */
  tone?: 'tip' | 'note' | 'see-also';
  label: string;
  children: ReactNode;
}

export function Callout({ tone = 'tip', label, children }: CalloutProps) {
  const icon =
    tone === 'tip'
      ? 'pi pi-bolt'
      : tone === 'note'
        ? 'pi pi-info-circle'
        : 'pi pi-external-link';
  return (
    <aside className={`fe-docs-callout is-${tone}`}>
      <span className="fe-docs-callout-icon" aria-hidden>
        <i className={icon} />
      </span>
      <div className="fe-docs-callout-body">
        <span className="fe-docs-callout-label">{label}</span>{' '}
        <span className="fe-docs-callout-text">{children}</span>
      </div>
    </aside>
  );
}
