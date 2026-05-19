import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { LoginForm } from './login-form';
import { LanguageSelector } from '@/components/LanguageSelector';

// Suspense wrapper is required because LoginForm reads `useSearchParams()`,
// which Next 15 forbids at the top of a prerendered page.
export default async function LoginPage() {
  const t = await getTranslations('accessPages');
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
      {/* Language selector — top-right corner, outside the card */}
      <div className="fixed top-4 right-4">
        <LanguageSelector />
      </div>

      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-[var(--color-fg)]">Gallium</h1>
          <p className="mt-2 text-sm text-[var(--color-muted)]">{t('login.subtitle')}</p>
        </div>
        <div className="bg-white rounded-2xl border border-[var(--color-border)] shadow-sm p-8">
          <Suspense fallback={<p className="text-sm text-[var(--color-muted)]">{t('login.loading')}</p>}>
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
