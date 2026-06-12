'use client';

// Form Engine — DocsModal article section card (with optional step badge).

import type { ReactNode } from 'react';

interface ArticleSectionProps {
  id: string;
  icon: string;
  title: string;
  step?: number;
  children: ReactNode;
}

export function ArticleSection({
  id,
  icon,
  title,
  step,
  children,
}: ArticleSectionProps) {
  return (
    <section
      className="fe-docs-section"
      data-fe-docs-section={id}
      id={`fe-docs-${id}`}
    >
      <header className="fe-docs-section-header">
        {step !== undefined && (
          <span className="fe-docs-section-step" aria-hidden>
            {step}
          </span>
        )}
        <span className="fe-docs-section-icon" aria-hidden>
          <i className={icon} />
        </span>
        <h3 className="fe-docs-section-title">{title}</h3>
      </header>
      <div className="fe-docs-section-body">{children}</div>
    </section>
  );
}
