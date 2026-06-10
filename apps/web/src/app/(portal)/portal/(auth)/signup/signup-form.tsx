'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { portalSignupSchema, type PortalSignupInput, PORTAL_LOCALES } from '@ga10/shared';
import { portalApi, PortalApiError } from '@/lib/api/portal-client';
import { SplitCardLayout } from '@/components/portal/PortalAuthLayout';
import {
  Field,
  Input,
  PasswordInput,
  Select,
  Button,
  Banner,
  Checkbox,
  PwMeter,
  pwStrength,
} from '@/components/portal/ui';

interface SignupOkResponse {
  beneficiaryId: string;
  email: string;
}

const LOCALE_LABELS: Record<string, string> = {
  en: 'English',
  es: 'Español',
  fr: 'Français',
  de: 'Deutsch',
  it: 'Italiano',
  pt: 'Português',
  ar: 'العربية',
};

export function SignupForm() {
  const t = useTranslations('portal.auth');
  const router = useRouter();
  const [serverErrorCode, setServerErrorCode] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<PortalSignupInput & { confirmPassword: string }>({
    resolver: zodResolver(
      portalSignupSchema
        .extend({ confirmPassword: portalSignupSchema.shape.password })
        .refine((d) => d.password === d.confirmPassword, {
          message: "Passwords don't match",
          path: ['confirmPassword'],
        }),
    ),
    mode: 'onBlur',
    defaultValues: { locale: 'en', dataConsent: false as never },
  });

  const passwordValue = watch('password') ?? '';
  const strength = pwStrength(passwordValue);

  async function onSubmit(data: PortalSignupInput & { confirmPassword: string }) {
    setServerErrorCode(null);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { confirmPassword, ...payload } = data;
    try {
      const result = await portalApi.post<SignupOkResponse>('/api/portal/signup', payload);
      const email = encodeURIComponent(result.email ?? data.email);
      router.push(`/portal/signup/check-email?email=${email}`);
    } catch (e) {
      if (e instanceof PortalApiError) {
        setServerErrorCode(e.code);
      } else {
        setServerErrorCode('network_error');
      }
    }
  }

  function getErrorMessage(): string | null {
    if (!serverErrorCode) return null;
    switch (serverErrorCode) {
      case 'email_taken':
        return t('signup.errorEmailTaken');
      case 'username_taken':
        return t('signup.errorUsernameTaken');
      case 'rate_limited':
        return t('signup.errorRateLimited');
      case 'network_error':
        return t('signup.errorNetwork');
      default:
        return t('signup.errorGeneric');
    }
  }

  const errorMessage = getErrorMessage();

  return (
    <SplitCardLayout>
      <h2
        style={{
          fontSize: 26,
          fontWeight: 700,
          marginBottom: 6,
          letterSpacing: '-0.025em',
          color: 'var(--fg-primary)',
        }}
      >
        {t('signup.heading')}
      </h2>
      <p style={{ margin: '0 0 20px', fontSize: 14, color: 'var(--fg-muted)', lineHeight: 1.5 }}>
        {t('signup.subheading')}
      </p>

      {errorMessage && (
        <div style={{ marginBottom: 16 }}>
          <Banner variant="danger">{errorMessage}</Banner>
        </div>
      )}

      <form
        onSubmit={handleSubmit(onSubmit)}
        style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        noValidate
      >
        {/* First / Last name */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field
            label={t('signup.firstName')}
            htmlFor="firstName"
            error={errors.firstName?.message}
            required
          >
            <Input
              id="firstName"
              autoComplete="given-name"
              error={!!errors.firstName}
              {...register('firstName')}
            />
          </Field>
          <Field
            label={t('signup.lastName')}
            htmlFor="lastName"
            error={errors.lastName?.message}
            required
          >
            <Input
              id="lastName"
              autoComplete="family-name"
              error={!!errors.lastName}
              {...register('lastName')}
            />
          </Field>
        </div>

        <Field
          label={t('signup.email')}
          htmlFor="email"
          error={errors.email?.message}
          required
        >
          <Input
            id="email"
            type="email"
            icon="mail"
            autoComplete="email"
            placeholder="you@example.com"
            error={!!errors.email}
            {...register('email')}
          />
        </Field>

        <Field
          label={t('signup.username')}
          htmlFor="username"
          error={errors.username?.message}
          hint={t('signup.usernameHint')}
          required
        >
          <Input
            id="username"
            icon="user"
            autoComplete="username"
            placeholder={t('signup.usernamePlaceholder')}
            error={!!errors.username}
            {...register('username')}
          />
        </Field>

        <Field
          label={t('signup.password')}
          htmlFor="password"
          error={errors.password?.message}
          required
        >
          <PasswordInput
            id="password"
            autoComplete="new-password"
            placeholder={t('signup.passwordPlaceholder')}
            error={!!errors.password}
            showLabel={t('login.showPassword')}
            hideLabel={t('login.hidePassword')}
            {...register('password')}
          />
          {passwordValue ? (
            <PwMeter
              s={strength}
              labels={[
                t('signup.pwWeak'),
                t('signup.pwFair'),
                t('signup.pwGood'),
                t('signup.pwStrong'),
              ]}
            />
          ) : null}
        </Field>

        <Field
          label={t('signup.confirmPassword')}
          htmlFor="confirmPassword"
          error={(errors as Record<string, { message?: string }>).confirmPassword?.message}
          required
        >
          <PasswordInput
            id="confirmPassword"
            autoComplete="new-password"
            error={!!(errors as Record<string, unknown>).confirmPassword}
            showLabel={t('login.showPassword')}
            hideLabel={t('login.hidePassword')}
            {...register('confirmPassword')}
          />
        </Field>

        <Field label={t('signup.language')} htmlFor="locale">
          <Select id="locale" {...register('locale')}>
            {PORTAL_LOCALES.map((l) => (
              <option key={l} value={l}>
                {LOCALE_LABELS[l] ?? l}
              </option>
            ))}
          </Select>
        </Field>

        <Checkbox
          label={
            <span>
              {t('signup.iAgree')}{' '}
              <a href="/legal/terms" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                {t('signup.terms')}
              </a>{' '}
              {t('signup.and')}{' '}
              <a href="/legal/privacy" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                {t('signup.privacy')}
              </a>
            </span>
          }
          {...register('dataConsent')}
        />
        {(errors as Record<string, { message?: string }>).dataConsent?.message && (
          <span style={{ fontSize: 12, color: 'var(--danger)' }}>
            {(errors as Record<string, { message?: string }>).dataConsent?.message}
          </span>
        )}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          block
          loading={isSubmitting}
          disabled={isSubmitting}
        >
          {isSubmitting ? t('signup.creating') : t('signup.createAccount')}
        </Button>
      </form>

      <div
        style={{
          textAlign: 'center',
          marginTop: 18,
          fontSize: 14,
          color: 'var(--fg-muted)',
          lineHeight: 1.5,
        }}
      >
        {t('signup.alreadyHaveAccount')}{' '}
        <Link href="/portal/login" style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'none' }}>
          {t('signup.signIn')}
        </Link>
      </div>
    </SplitCardLayout>
  );
}
