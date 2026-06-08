// Form Engine — FormEngineBreadcrumb (spec §2).
//
// The section breadcrumb (`Gallium / Admin / Form Engine`). A small,
// presentational trail: leading crumbs are links, the last crumb is the current
// page (rendered plain). The section layout uses it with the default trail;
// nested screens (Editor / Reviewer) can pass their own `items`.
//
// Server-safe (no client hooks) — it renders `next/link` anchors only.

import Link from 'next/link';

export interface BreadcrumbItem {
  label: string;
  /** Omit for the current (non-link) crumb — typically the last item. */
  href?: string;
}

export interface FormEngineBreadcrumbProps {
  items: BreadcrumbItem[];
  className?: string;
}

export function FormEngineBreadcrumb({
  items,
  className,
}: FormEngineBreadcrumbProps) {
  return (
    <nav
      className={['fe-breadcrumb', className].filter(Boolean).join(' ')}
      aria-label="Breadcrumb"
    >
      {items.map((item, i) => {
        const isLast = i === items.length - 1;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: breadcrumb items have no stable id and labels may repeat; label+index is the canonical identity
          <span key={`${item.label}-${i}`} style={{ display: 'contents' }}>
            {item.href && !isLast ? (
              <Link href={item.href}>{item.label}</Link>
            ) : (
              <span
                className={isLast ? 'fe-breadcrumb-current' : undefined}
                aria-current={isLast ? 'page' : undefined}
              >
                {item.label}
              </span>
            )}
            {!isLast && (
              <span className="fe-breadcrumb-sep" aria-hidden>
                /
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}
