'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { signupSchema, type SignupFormValues } from '@ga10/shared';
import { ApiError, signup } from '@/lib/api/auth';
import { useToast } from '@/context/ToastContext';
import {
  AuthField,
  AuthSuccess,
  Banner,
  PasswordField,
  PasswordRequirementsChecklist,
  ProgressBar,
  SubmitButton,
} from '@/components/auth';

type ServerKind = 'email_taken' | 'rate_limited' | 'generic';

export function SignupForm() {
  const t = useTranslations('accessPages');
  const toast = useToast();
  const router = useRouter();
  const [server, setServer] = useState<{ kind: ServerKind; code?: string } | null>(null);
  const [shake, setShake] = useState(false);
  const [done, setDone] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<SignupFormValues>({
    resolver: zodResolver(signupSchema),
    mode: 'onBlur',
  });

  const pwValue = watch('password') ?? '';
  const ruleLabels = {
    length: t('passwordRules.length'),
    number: t('passwordRules.number'),
    symbol: t('passwordRules.symbol'),
  };

  async function onSubmit(data: SignupFormValues) {
    setServer(null);
    try {
      await signup({
        email: data.email,
        password: data.password,
        firstName: data.firstName || undefined,
        lastName: data.lastName || undefined,
      });
      setDone(true);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'unknown';
      if (code === 'email_taken') {
        setServer({ kind: 'email_taken' });
        setShake(true);
        setTimeout(() => setShake(false), 260);
        toast.error(t('signup.signupFailed'), t('signup.banner.emailTakenBody'));
      } else if (code === 'rate_limited') {
        setServer({ kind: 'rate_limited' });
      } else {
        setServer({ kind: 'generic', code });
      }
    }
  }

  if (done) {
    return (
      <AuthSuccess
        title={t('signup.successTitle')}
        body={t('signup.successBody')}
        ctas={
          <button type="button" className="btn btn-primary" onClick={() => router.push('/consent?next=/')}>
            {t('signup.continueConsent')}
          </button>
        }
      />
    );
  }

  const first = register('firstName');
  const last = register('lastName');
  const email = register('email');
  const pw = register('password');

  return (
    <>
      <ProgressBar active={isSubmitting} label={t('login.loading')} />
      <div className="auth-heading">
        <h1 className="auth-title">{t('signup.title')}</h1>
        <p className="auth-subtitle">{t('signup.subtitle')}</p>
      </div>

      <form className={`auth-form${shake ? ' shake' : ''}`} onSubmit={handleSubmit(onSubmit)} noValidate style={{ marginTop: 24 }}>
        {server?.kind === 'email_taken' && (
          <Banner
            kind="error"
            title={t('signup.banner.emailTakenTitle')}
            cta={
              <Link className="link" href="/login">
                {t('signup.banner.signInInstead')}
              </Link>
            }
          >
            {t('signup.banner.emailTakenBody')}
          </Banner>
        )}
        {server?.kind === 'rate_limited' && (
          <Banner kind="warning" title={t('signup.banner.rateLimitedTitle')}>
            {t('signup.banner.rateLimitedBody')}
          </Banner>
        )}
        {server?.kind === 'generic' && <Banner kind="error">{t('signup.errors.generic', { code: server.code ?? 'unknown' })}</Banner>}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <AuthField
            id="su-first"
            label={t('signup.firstNameLabel')}
            icon="user"
            autoComplete="given-name"
            placeholder={t('signup.firstNamePlaceholder')}
            error={errors.firstName?.message}
            {...first}
          />
          <AuthField
            id="su-last"
            label={t('signup.lastNameLabel')}
            autoComplete="family-name"
            placeholder={t('signup.lastNamePlaceholder')}
            error={errors.lastName?.message}
            {...last}
          />
        </div>

        <AuthField
          id="su-email"
          label={t('signup.emailLabel')}
          icon="envelope"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder={t('login.emailPlaceholder')}
          error={errors.email?.message}
          {...email}
        />

        <div>
          <PasswordField
            id="su-pw"
            label={t('signup.passwordLabel')}
            autoComplete="new-password"
            placeholder={t('signup.passwordPlaceholder')}
            showLabel={t('login.showPassword')}
            hideLabel={t('login.hidePassword')}
            error={errors.password?.message}
            {...pw}
          />
          <PasswordRequirementsChecklist value={pwValue} labels={ruleLabels} />
        </div>

        <SubmitButton loading={isSubmitting} loadingLabel={t('signup.creating')}>
          {t('signup.createAccount')}
        </SubmitButton>
      </form>

      <div className="beneficiary-link">
        {t('signup.alreadyHaveAccount')}
        <Link className="link" href="/login">
          {t('signup.signIn')}
        </Link>
      </div>
    </>
  );
}
