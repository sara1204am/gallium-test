'use client';

import { useRouter } from 'next/navigation';

interface ForbiddenViewProps {
  /** Override the main title. Defaults to "Sin acceso". */
  title?: string;
  /** Override the body message. */
  message?: string;
  /** Override the label of the action button. Defaults to "Ir al inicio". */
  actionLabel?: string;
  /** Override the action. Defaults to router.replace('/'). */
  onAction?: () => void;
}

/**
 * Full-page "access denied" view for 403 Forbidden scenarios.
 *
 * Use this when the user IS authenticated but does not have the required
 * permissions to view a page or section. For expired sessions (401) the
 * QueryProvider's global handler redirects to /login automatically.
 *
 * @example
 * if (isForbidden) return <ForbiddenView />;
 */
export function ForbiddenView({
  title = 'Sin acceso',
  message = 'No tienes permisos para acceder a esta sección. Si crees que esto es un error, contacta a tu administrador.',
  actionLabel = 'Ir al inicio',
  onAction,
}: ForbiddenViewProps) {
  const router = useRouter();

  function handleAction() {
    if (onAction) {
      onAction();
    } else {
      router.replace('/');
    }
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] px-4">
      <div className="text-center max-w-sm">
        {/* Icon */}
        <div className="mb-5 flex justify-center">
          <span
            className="flex items-center justify-center w-16 h-16 rounded-full bg-amber-50 border border-amber-200"
            aria-hidden="true"
          >
            <i className="pi pi-lock text-3xl text-amber-500" />
          </span>
        </div>

        {/* Copy */}
        <h1 className="text-xl font-semibold text-gray-900 mb-2">{title}</h1>
        <p className="text-sm text-gray-500 mb-7 leading-relaxed">{message}</p>

        {/* Action */}
        <button
          type="button"
          onClick={handleAction}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
        >
          <i className="pi pi-home text-xs" aria-hidden="true" />
          {actionLabel}
        </button>
      </div>
    </div>
  );
}
