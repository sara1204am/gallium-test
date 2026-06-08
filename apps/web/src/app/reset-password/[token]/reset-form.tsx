'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { resetPasswordSchema, type ResetPasswordFormValues } from '@ga10/shared';
import { ApiError, resetPassword } from '@/lib/api/auth';
import {
  AuthSuccess,
  Banner,
  Icon,
  PasswordField,
  PasswordRequirementsChecklist,
  ProgressBar,
  StepIndicator,
  SubmitButton,
} from '@/components/auth';
import { BackLink } from '@/app/_auth/BackLink';

type Phase = 'form' | 'invalid' | 'success';

export function ResetForm({ token }: { token: string }) {
  const t = useTranslations('accessPages');
  const router = useRouter();
  // No token-verify endpoint exists in the backend, so we render the form
  // directly; invalid/expired tokens surface on submit (token_invalid).
  const [phase, setPhase] = useState<Phase>(token ? 'form' : 'invalid');
  const [rateLimited, setRateLimited] = useState(false);
  const [shake, setShake] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    mode: 'onBlur',
  });

  const pwValue = watch('password') ?? '';
  const ruleLabels = {
    length: t('passwordRules.length'),
    number: t('passwordRules.number'),
    symbol: t('passwordRules.symbol'),
  };

  async function onSubmit(data: ResetPasswordFormValues) {
    setRateLimited(false);
    try {
      await resetPassword({ token, password: data.password });
      setPhase('success');
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'unknown';
      if (code === 'token_invalid' || code === 'invalid') {
        setPhase('invalid');
      } else if (code === 'rate_limited') {
        setRateLimited(true);
        setShake(true);
        setTimeout(() => setShake(false), 260);
      } else {
        setRateLimited(false);
        setShake(true);
        setTimeout(() => setShake(false), 260);
      }
    }
  }

  if (phase === 'invalid') {
    return (
      <>
        <div style={{ marginBottom: 18 }}>
          <BackLink label={t('resetPassword.invalid.backToSignIn')} />
        </div>
        <div className="success-wrap">
          <div
            className="success-check"
            style={{
              background: 'var(--c-warning-weak)',
              borderColor: 'var(--c-warning-border)',
              color: 'var(--c-warning)',
            }}
          >
            <Icon name="warning" size={34} />
          </div>
          <h1 className="auth-title">{t('resetPassword.invalid.title')}</h1>
          <p className="auth-subtitle">{t('resetPassword.invalid.body')}</p>
          <div className="success-cta-col">
            <Link className="btn btn-primary" href="/forgot-password">
              {t('resetPassword.invalid.requestNew')}
            </Link>
            <Link className="btn btn-secondary" href="/login">
              {t('resetPassword.invalid.backToSignIn')}
            </Link>
          </div>
        </div>
      </>
    );
  }

  if (phase === 'success') {
    return (
      <AuthSuccess
        title={t('resetPassword.success.title')}
        body={t('resetPassword.success.body')}
        autoRedirect={5}
        onRedirect={() => {
          router.push('/');
          router.refresh();
        }}
        redirectingText={(s) => t('login.redirecting', { seconds: s })}
        ctas={
          <Link className="btn btn-primary" href="/">
            {t('resetPassword.success.goDashboard')}
          </Link>
        }
      />
    );
  }

  const pw = register('password');
  const confirm = register('confirm');

  return (
    <>
      <div style={{ marginBottom: 18 }}>
        <BackLink label={t('resetPassword.invalid.backToSignIn')} />
      </div>
      <StepIndicator
        steps={[t('steps.email'), t('steps.newPassword')]}
        current={2}
        ariaLabel={t('steps.ariaLabel', { current: 2, total: 2 })}
      />
      <ProgressBar active={isSubmitting} label={t('login.loading')} />
      <div className="auth-heading">
        <h1 className="auth-title">{t('resetPassword.title')}</h1>
        <p className="auth-subtitle">{t('resetPassword.subtitle')}</p>
      </div>
      <form className={`auth-form${shake ? ' shake' : ''}`} onSubmit={handleSubmit(onSubmit)} noValidate style={{ marginTop: 24 }}>
        {rateLimited && (
          <Banner kind="warning" title={t('resetPassword.banner.rateLimitedTitle')}>
            {t('resetPassword.banner.rateLimitedBody')}
          </Banner>
        )}
        <div>
          <PasswordField
            id="rp-pw"
            label={t('resetPassword.newPasswordLabel')}
            autoComplete="new-password"
            placeholder={t('resetPassword.passwordPlaceholder')}
            showLabel={t('login.showPassword')}
            hideLabel={t('login.hidePassword')}
            autoFocus
            error={errors.password?.message}
            {...pw}
          />
          <PasswordRequirementsChecklist value={pwValue} labels={ruleLabels} />
        </div>
        <PasswordField
          id="rp-confirm"
          label={t('resetPassword.confirmPasswordLabel')}
          autoComplete="new-password"
          placeholder={t('resetPassword.confirmPlaceholder')}
          showLabel={t('login.showPassword')}
          hideLabel={t('login.hidePassword')}
          error={errors.confirm?.message}
          {...confirm}
        />
        <SubmitButton loading={isSubmitting} loadingLabel={t('resetPassword.resetting')}>
          {t('resetPassword.updatePassword')}
        </SubmitButton>
      </form>
    </>
  );
}
