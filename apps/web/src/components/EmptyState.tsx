'use client';

import type { ReactNode } from 'react';

interface EmptyStateProps {
  /** Icon class name (e.g., 'pi pi-inbox' from PrimeIcons) or ReactNode */
  icon?: string | ReactNode;
  /** Main heading */
  title: string;
  /** Optional description text */
  description?: string;
  /** Optional action button or ReactNode */
  action?: ReactNode;
  /** Accessibility label for the icon */
  iconAriaLabel?: string;
}

export function EmptyState({
  icon = 'pi pi-inbox',
  title,
  description,
  action,
  iconAriaLabel,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <div className="mb-4">
        {typeof icon === 'string' ? (
          <i
            className={`${icon} text-4xl text-gray-300`}
            {...(iconAriaLabel
              ? { role: 'img' as const, 'aria-label': iconAriaLabel }
              : { 'aria-hidden': true as const })}
          />
        ) : (
          <div className="text-4xl text-gray-300">{icon}</div>
        )}
      </div>

      <h3 className="text-lg font-medium text-gray-900 mb-1">{title}</h3>

      {description && (
        <p className="text-sm text-gray-500 mb-4 max-w-sm">{description}</p>
      )}

      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
