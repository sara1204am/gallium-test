'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { portalResetPasswordSchema, type PortalResetPasswordInput } from '@ga10/shared';
import { portalApi, PortalApiError } from '@/lib/api/portal-client';
import { CenteredCardLayout } from '@/components/portal/PortalAuthLayout';
import {
  Field,
  PasswordInput,
  Button,
  Banner,
  PwMeter,
  pwStrength,
} from '@/components/portal/ui';
import { useToast } from '@/components/portal/ui';

export function ResetPasswordForm() {
  const t = useTranslations('portal.auth');
  const toast = useToast();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';

  const [serverErrorCode, setServerErrorCode] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<PortalResetPasswordInput>({
    resolver: zodResolver(portalResetPasswordSchema),
    mode: 'onBlur',
    defaultValues: { token, newPassword: '', confirmPassword: '' },
  });

  const newPasswordValue = watch('newPassword') ?? '';
  const strength = pwStrength(newPasswordValue);

  // No token in URL
  if (!token) {
    return (
      <CenteredCardLayout icon="alertCircle" iconBg="var(--danger)" title={t('resetPassword.errorHeading')}>
        <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--fg-muted)', margin: '0 0 22px' }}>
          {t('resetPassword.errorInvalid')}
        </p>
        <Link
          href="/portal/forgot-password"
          style={{
            display: 'block',
            textAlign: 'center',
            padding: '0 22px',
            height: 48,
            lineHeight: '48px',
            borderRadius: 'var(--r-md)',
            background: 'var(--primary)',
            color: '#fff',
            fontWeight: 600,
            fontSize: 15,
            textDecoration: 'none',
          }}
        >
          {t('resetPassword.requestNewLink')}
        </Link>
      </CenteredCardLayout>
    );
  }

  async function onSubmit(data: PortalResetPasswordInput) {
    setServerErrorCode(null);
    try {
      await portalApi.post('/api/portal/reset-password', data);
      toast.success(t('resetPassword.successToastTitle'), t('resetPassword.successToastBody'));
      setDone(true);
    } catch (e) {
      if (e instanceof PortalApiError) {
        if (e.code === 'token_expired' || e.code === 'token_not_found') {
          setServerErrorCode('expired');
        } else {
          setServerErrorCode(e.code);
        }
      } else {
        setServerErrorCode('network_error');
      }
    }
  }

  // Success state
  if (done) {
    return (
      <CenteredCardLayout icon="checkCircle" iconBg="var(--success)" title={t('resetPassword.successHeading')}>
        <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--fg-muted)', margin: '0 0 22px' }}>
          {t('resetPassword.successBody')}
        </p>
        <Link
          href="/portal/login"
          style={{
            display: 'block',
            textAlign: 'center',
            padding: '0 22px',
            height: 48,
            lineHeight: '48px',
            borderRadius: 'var(--r-md)',
            background: 'var(--primary)',
            color: '#fff',
            fontWeight: 600,
            fontSize: 15,
            textDecoration: 'none',
          }}
        >
          {t('resetPassword.goToSignIn')}
        </Link>
      </CenteredCardLayout>
    );
  }

  // Expired/invalid token returned from API
  if (serverErrorCode === 'expired') {
    return (
      <CenteredCardLayout icon="alertCircle" iconBg="var(--danger)" title={t('resetPassword.errorHeading')}>
        <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--fg-muted)', margin: '0 0 22px' }}>
          {t('resetPassword.errorExpired')}
        </p>
        <Link
          href="/portal/forgot-password"
          style={{
            display: 'block',
            textAlign: 'center',
            padding: '0 22px',
            height: 48,
            lineHeight: '48px',
            borderRadius: 'var(--r-md)',
            background: 'var(--primary)',
            color: '#fff',
            fontWeight: 600,
            fontSize: 15,
            textDecoration: 'none',
          }}
        >
          {t('resetPassword.requestNewLink')}
        </Link>
      </CenteredCardLayout>
    );
  }

  function getErrorMessage(): string | null {
    if (!serverErrorCode) return null;
    if (serverErrorCode === 'network_error') return t('signup.errorNetwork');
    return t('signup.errorGeneric');
  }

  const errorMessage = getErrorMessage();

  return (
    <CenteredCardLayout icon="lock" title={t('resetPassword.heading')}>
      <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--fg-muted)', margin: '0 0 22px' }}>
        {t('resetPassword.subheading')}
      </p>

      {errorMessage && (
        <div style={{ marginBottom: 16 }}>
          <Banner variant="danger">{errorMessage}</Banner>
        </div>
      )}

      <form
        onSubmit={handleSubmit(onSubmit)}
        style={{ display: 'flex', flexDirection: 'column', gap: 14, textAlign: 'left' }}
        noValidate
      >
        <input type="hidden" {...register('token')} />

        <Field
          label={t('resetPassword.newPassword')}
          htmlFor="newPassword"
          error={errors.newPassword?.message}
          required
        >
          <PasswordInput
            id="newPassword"
            autoComplete="new-password"
            placeholder={t('signup.passwordPlaceholder')}
            error={!!errors.newPassword}
            showLabel={t('login.showPassword')}
            hideLabel={t('login.hidePassword')}
            {...register('newPassword')}
          />
          {newPasswordValue ? (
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
          label={t('resetPassword.confirmPassword')}
          htmlFor="confirmPassword"
          error={errors.confirmPassword?.message}
          required
        >
          <PasswordInput
            id="confirmPassword"
            autoComplete="new-password"
            error={!!errors.confirmPassword}
            showLabel={t('login.showPassword')}
            hideLabel={t('login.hidePassword')}
            {...register('confirmPassword')}
          />
        </Field>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          block
          loading={isSubmitting}
          disabled={isSubmitting}
        >
          {isSubmitting ? t('resetPassword.updating') : t('resetPassword.updatePassword')}
        </Button>
      </form>
    </CenteredCardLayout>
  );
}
