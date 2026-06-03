import type { ReactNode } from 'react';

interface SettingsSectionProps {
  title: string;
  description?: string;
  /** Optional action rendered to the right of the heading (e.g. a button). */
  action?: ReactNode;
  children: ReactNode;
  /** Optional id for aria-labelledby wiring. */
  id?: string;
}

/**
 * Visual primitive used by every settings page: a card with a heading,
 * optional description, an optional header action slot, and a body.
 * No business logic. Uses project theme tokens (no inline styles, no
 * hardcoded colors) so it follows light/dark/theme automatically.
 */
export function SettingsSection({ title, description, action, children, id }: SettingsSectionProps) {
  const headingId = id ? `${id}-heading` : undefined;
  return (
    <section
      aria-labelledby={headingId}
      className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-5 sm:p-6 shadow-[var(--shadow-sm)]"
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id={headingId} className="m-0 text-[17px] font-semibold text-[var(--color-fg)]">
            {title}
          </h2>
          {description && (
            <p className="mt-1 mb-0 text-sm text-[var(--color-muted)]">{description}</p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </section>
  );
}
