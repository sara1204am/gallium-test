'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { portalLoginSchema, type PortalLoginInput } from '@ga10/shared';
import { portalApi, PortalApiError } from '@/lib/api/portal-client';
import type { PortalDto } from '@/server/services/system-settings.service';
import type { BrandingDto } from '@/server/services/system-settings.service';
import {
  Field,
  Input,
  PasswordInput,
  Button,
  Banner,
  Checkbox,
} from '@/components/portal/ui';

interface LoginOkResponse {
  beneficiaryId: string;
  next: string;
}

export interface LoginFormProps {
  portalConfig: PortalDto;
  branding: BrandingDto;
}

export function LoginForm({ portalConfig, branding }: LoginFormProps) {
  const t = useTranslations('portal.auth');
  const router = useRouter();
  const [serverErrorCode, setServerErrorCode] = useState<string | null>(null);

  const showRemember = portalConfig.showSignup;
  const showForgot = true;
  const showSignup = portalConfig.showSignup;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<PortalLoginInput>({
    resolver: zodResolver(portalLoginSchema),
    mode: 'onBlur',
    defaultValues: { usernameOrEmail: '', password: '', remember: false },
  });

  async function onSubmit(data: PortalLoginInput) {
    setServerErrorCode(null);
    try {
      const result = await portalApi.post<LoginOkResponse>('/api/portal/login', data);
      router.push(result.next ?? '/portal');
    } catch (e) {
      if (e instanceof PortalApiError) {
        setServerErrorCode(e.code);
      } else {
        setServerErrorCode('network_error');
      }
    }
  }

  function getBannerVariant(): 'danger' | 'warning' | 'info' {
    if (serverErrorCode === 'account_locked') return 'danger';
    if (serverErrorCode === 'email_not_verified') return 'info';
    return 'danger';
  }

  function getErrorMessage(): string | null {
    if (!serverErrorCode) return null;
    switch (serverErrorCode) {
      case 'invalid_credentials':
        return t('login.errorInvalidCredentials');
      case 'account_locked':
        return t('login.errorAccountLocked');
      case 'email_not_verified':
        return t('login.errorEmailNotVerified');
      case 'account_suspended':
        return t('login.errorAccountSuspended');
      case 'rate_limited':
        return t('login.errorRateLimited');
      case 'network_error':
        return t('login.errorNetwork');
      default:
        return t('login.errorGeneric');
    }
  }

  const errorMessage = getErrorMessage();

  return (
    <>
      <h2
        style={{
          fontSize: 26,
          fontWeight: 700,
          marginBottom: 6,
          letterSpacing: '-0.025em',
          color: 'var(--fg-primary)',
        }}
      >
        {t('login.heading')}
      </h2>
      <p style={{ margin: '0 0 24px', fontSize: 14, color: 'var(--fg-muted)', lineHeight: 1.5 }}>
        {t('login.subheading')}
      </p>

      {errorMessage && (
        <div style={{ marginBottom: 16 }}>
          <Banner variant={getBannerVariant()}>{errorMessage}</Banner>
        </div>
      )}

      <form
        onSubmit={handleSubmit(onSubmit)}
        style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
        noValidate
      >
        <Field
          label={t('login.usernameOrEmail')}
          htmlFor="usernameOrEmail"
          error={errors.usernameOrEmail?.message}
          required
        >
          <Input
            id="usernameOrEmail"
            icon="user"
            autoComplete="username"
            placeholder={t('login.usernameOrEmailPlaceholder')}
            error={!!errors.usernameOrEmail}
            {...register('usernameOrEmail')}
          />
        </Field>

        <Field
          label={t('login.password')}
          htmlFor="password"
          error={errors.password?.message}
          required
        >
          <PasswordInput
            id="password"
            autoComplete="current-password"
            placeholder={t('login.passwordPlaceholder')}
            error={!!errors.password}
            showLabel={t('login.showPassword')}
            hideLabel={t('login.hidePassword')}
            {...register('password')}
          />
        </Field>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          {showRemember && <Checkbox label={t('login.rememberMe')} {...register('remember')} />}
          {showForgot && (
            <Link
              href="/portal/forgot-password"
              style={{ fontSize: 13, color: 'var(--primary)', fontWeight: 600, textDecoration: 'none' }}
            >
              {t('login.forgotPassword')}
            </Link>
          )}
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          block
          loading={isSubmitting}
          disabled={isSubmitting}
        >
          {isSubmitting ? t('login.signingIn') : t('login.signIn')}
        </Button>
      </form>

      {showSignup && (
        <div
          style={{
            textAlign: 'center',
            marginTop: 22,
            fontSize: 14,
            color: 'var(--fg-muted)',
            lineHeight: 1.5,
          }}
        >
          {t('login.noAccount')}{' '}
          <Link href="/portal/signup" style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'none' }}>
            {t('login.createAccount')}
          </Link>
        </div>
      )}
    </>
  );
}
