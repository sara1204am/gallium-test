import { getTranslations } from 'next-intl/server';
import { AuthScreen } from '@/app/_auth/AuthScreen';
import { BackLink } from '@/app/_auth/BackLink';
import { StepIndicator } from '@/components/auth';
import { ForgotForm } from './forgot-form';

export default async function ForgotPasswordPage() {
  const t = await getTranslations('accessPages');
  const step = (
    <StepIndicator
      steps={[t('steps.email'), t('steps.newPassword')]}
      current={1}
      ariaLabel={t('steps.ariaLabel', { current: 1, total: 2 })}
    />
  );
  return (
    <AuthScreen backLink={<BackLink label={t('forgotPassword.backToSignIn')} />} stepIndicator={step}>
      <ForgotForm />
    </AuthScreen>
  );
}
