import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { AuthScreen } from '@/app/_auth/AuthScreen';
import { LoginForm } from './login-form';

// Suspense wrapper is required because LoginForm reads `useSearchParams()`,
// which Next 15 forbids at the top of a prerendered page.
export default async function LoginPage() {
  const t = await getTranslations('accessPages');
  return (
    <AuthScreen>
      <Suspense fallback={<p className="auth-subtitle">{t('login.loading')}</p>}>
        <LoginForm />
      </Suspense>
    </AuthScreen>
  );
}
