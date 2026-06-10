import { getTranslations } from 'next-intl/server';
import { AuthScreen } from '@/app/_auth/AuthScreen';
import { BackLink } from '@/app/_auth/BackLink';
import { SignupForm } from './signup-form';

export default async function SignupPage() {
  const t = await getTranslations('accessPages');
  return (
    <AuthScreen backLink={<BackLink label={t('signup.backToSignIn')} />}>
      <SignupForm />
    </AuthScreen>
  );
}
