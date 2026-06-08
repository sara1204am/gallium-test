// Form Engine — SectionHeader (spec §2).
//
// The section chrome header: breadcrumb, H1 title, descriptive subtitle, an
// optional right-aligned actions slot, and a slot for the sub-nav (rendered
// below the title). The section layout passes the canonical breadcrumb + the
// shell title/subtitle; nested screens can reuse it with their own props.
//
// Server-safe (no client hooks) — composed of plain markup + FormEngineBreadcrumb.

import type { ReactNode } from 'react';
import {
  FormEngineBreadcrumb,
  type BreadcrumbItem,
} from './FormEngineBreadcrumb';

export interface SectionHeaderProps {
  breadcrumb: BreadcrumbItem[];
  title: string;
  subtitle?: string;
  /** Right-aligned actions (buttons). */
  actions?: ReactNode;
  /** The sub-nav (or any tabs), rendered under the title block. */
  nav?: ReactNode;
  className?: string;
}

export function SectionHeader({
  breadcrumb,
  title,
  subtitle,
  actions,
  nav,
  className,
}: SectionHeaderProps) {
  return (
    <header
      className={['fe-section-header', className].filter(Boolean).join(' ')}
    >
      <FormEngineBreadcrumb items={breadcrumb} />
      <div className="fe-section-header-top">
        <div className="fe-section-header-main">
          <h1>{title}</h1>
          {subtitle && <p className="fe-section-subtitle">{subtitle}</p>}
        </div>
        {actions && <div className="fe-section-header-actions">{actions}</div>}
      </div>
      {nav}
    </header>
  );
}
