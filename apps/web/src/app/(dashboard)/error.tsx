'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

// Heuristic: detect auth-related errors surfaced by RSC throws or server
// actions. The error message or name may contain the http status code or the
// error code set by our HttpError hierarchy.
function getAuthKind(error: Error): 'unauthorized' | 'forbidden' | null {
  const text = `${error.name} ${error.message}`.toLowerCase();
  if (text.includes('401') || text.includes('unauthorized') || text.includes('token')) return 'unauthorized';
  if (text.includes('403') || text.includes('forbidden') || text.includes('permission')) return 'forbidden';
  return null;
}

export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  const t = useTranslations('dashboardPages');
  const authKind = getAuthKind(error);

  useEffect(() => {
    console.error('Dashboard error:', error);
  }, [error]);

  // 401 — session expired or invalid. Redirect to login preserving the current
  // path via ?next= so the user returns here after re-authenticating.
  if (authKind === 'unauthorized') {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50 px-4">
        <div className="text-center max-w-sm">
          <div className="mb-5 flex justify-center">
            <span className="flex items-center justify-center w-16 h-16 rounded-full bg-yellow-50 border border-yellow-200">
              <i className="pi pi-lock text-3xl text-yellow-500" aria-hidden="true" />
            </span>
          </div>
          <h1 className="text-xl font-semibold text-gray-900 mb-2">{t('error.sessionExpiredTitle')}</h1>
          <p className="text-sm text-gray-500 mb-7 leading-relaxed">
            {t('error.sessionExpiredMessage')}
          </p>
          <button
            type="button"
            onClick={() => {
              const next = encodeURIComponent(window.location.pathname + window.location.search);
              window.location.replace(`/login?next=${next}`);
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            <i className="pi pi-sign-in text-xs" aria-hidden="true" />
            {t('error.goToLogin')}
          </button>
        </div>
      </div>
    );
  }

  // 403 — authenticated but no permission for this section.
  if (authKind === 'forbidden') {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50 px-4">
        <div className="text-center max-w-sm">
          <div className="mb-5 flex justify-center">
            <span className="flex items-center justify-center w-16 h-16 rounded-full bg-amber-50 border border-amber-200">
              <i className="pi pi-lock text-3xl text-amber-500" aria-hidden="true" />
            </span>
          </div>
          <h1 className="text-xl font-semibold text-gray-900 mb-2">{t('error.forbiddenTitle')}</h1>
          <p className="text-sm text-gray-500 mb-7 leading-relaxed">
            {t('error.forbiddenMessage')}
          </p>
          <button
            type="button"
            onClick={() => router.replace('/')}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            <i className="pi pi-home text-xs" aria-hidden="true" />
            {t('error.goHome')}
          </button>
        </div>
      </div>
    );
  }

  // Generic error — not auth-related.
  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50 px-4">
      <div className="text-center max-w-md">
        <div className="mb-4">
          <i className="pi pi-exclamation-circle text-4xl text-red-500" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">{t('error.genericTitle')}</h1>
        <p className="text-gray-600 text-sm mb-6">
          {t('error.genericMessage')}
        </p>
        <div className="flex gap-3 justify-center">
          <button
            type="button"
            onClick={reset}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors"
          >
            {t('error.tryAgain')}
          </button>
          <Link
            href="/"
            className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg font-medium hover:bg-gray-100 transition-colors"
          >
            {t('error.goHome')}
          </Link>
        </div>
        {error.digest && (
          <p className="mt-4 text-xs text-gray-400 font-mono">{t('error.errorId', { id: error.digest })}</p>
        )}
      </div>
    </div>
  );
}
