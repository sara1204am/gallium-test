'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { forgotPasswordSchema, type ForgotPasswordFormValues } from '@ga10/shared';
import { ApiError, forgotPassword } from '@/lib/api/auth';
import { AuthField, Banner, Icon, ProgressBar, SubmitButton } from '@/components/auth';

export function ForgotForm() {
  const t = useTranslations('accessPages');
  const [sent, setSent] = useState(false);
  const [sentEmail, setSentEmail] = useState('');
  const [rateLimited, setRateLimited] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    mode: 'onBlur',
  });

  async function onSubmit(data: ForgotPasswordFormValues) {
    setRateLimited(false);
    try {
      await forgotPassword(data.email);
      setSentEmail(data.email);
      setSent(true); // anti-enumeration: always the "sent" state on success
    } catch (e) {
      if (e instanceof ApiError && e.code === 'rate_limited') {
        setRateLimited(true);
      } else {
        // Any other failure still shows "sent" — never reveal account existence.
        setSentEmail(data.email);
        setSent(true);
      }
    }
  }

  if (sent) {
    const masked = sentEmail.replace(/^(.).*(@.*)$/, '$1•••$2');
    return (
      <div className="success-wrap" style={{ alignItems: 'stretch', textAlign: 'left' }}>
        <div className="success-check" style={{ margin: '0 0 18px' }}>
          <Icon name="envelope" size={32} />
        </div>
        <h1 className="auth-title">{t('forgotPassword.sentTitle')}</h1>
        <p className="auth-subtitle">
          {t.rich('forgotPassword.sentBody', { email: masked, b: (c) => <b>{c}</b> })}
        </p>
        <div className="success-cta-col">
          <Link className="btn btn-secondary" href="/login">
            {t('forgotPassword.backToSignIn')}
          </Link>
          <button type="button" className="btn-ghost" style={{ alignSelf: 'center' }} onClick={() => setSent(false)}>
            {t('forgotPassword.useDifferentEmail')}
          </button>
        </div>
      </div>
    );
  }

  const email = register('email');

  return (
    <>
      <ProgressBar active={isSubmitting} label={t('login.loading')} />
      <div className="auth-heading">
        <h1 className="auth-title">{t('forgotPassword.title')}</h1>
        <p className="auth-subtitle">{t('forgotPassword.subtitle')}</p>
      </div>
      <form className="auth-form" onSubmit={handleSubmit(onSubmit)} noValidate style={{ marginTop: 24 }}>
        {rateLimited && (
          <Banner kind="warning" title={t('forgotPassword.banner.rateLimitedTitle')}>
            {t('forgotPassword.banner.rateLimitedBody')}
          </Banner>
        )}
        <AuthField
          id="fp-email"
          label={t('forgotPassword.emailLabel')}
          icon="envelope"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder={t('login.emailPlaceholder')}
          autoFocus
          error={errors.email?.message}
          {...email}
        />
        <SubmitButton loading={isSubmitting} loadingLabel={t('forgotPassword.sending')} icon="envelope">
          {t('forgotPassword.sendLink')}
        </SubmitButton>
      </form>
    </>
  );
}
