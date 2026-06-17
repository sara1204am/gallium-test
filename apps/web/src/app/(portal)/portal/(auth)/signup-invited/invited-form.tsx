'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { portalSignupInvitedSchema, type PortalSignupInvitedInput, passwordSchema } from '@ga10/shared';
import type { z } from 'zod';
import { portalApi, PortalApiError } from '@/lib/api/portal-client';
import { SplitCardLayout, CenteredCardLayout } from '@/components/portal/PortalAuthLayout';
import {
  Field,
  Input,
  PasswordInput,
  Button,
  Banner,
  PwMeter,
  pwStrength,
} from '@/components/portal/ui';

interface InvitedSignupResponse {
  beneficiaryId: string;
  next: string;
}

const invitedFormSchema = portalSignupInvitedSchema
  .extend({ confirmPassword: passwordSchema })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords don't match",
    path: ['confirmPassword'],
  });

type InvitedFormInput = z.infer<typeof invitedFormSchema>;

export function InvitedForm() {
  const t = useTranslations('portal.auth');
  const router = useRouter();
  const searchParams = useSearchParams();
  const code = searchParams.get('code') ?? '';

  const [serverErrorCode, setServerErrorCode] = useState<string | null>(null);
  const [invalidCode, setInvalidCode] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<InvitedFormInput>({
    resolver: zodResolver(invitedFormSchema),
    mode: 'onBlur',
    defaultValues: { invitationCode: code, username: '', password: '', confirmPassword: '' },
  });

  useEffect(() => {
    if (!code) setInvalidCode(true);
  }, [code]);

  const passwordValue = watch('password') ?? '';
  const strength = pwStrength(passwordValue);

  async function onSubmit(data: InvitedFormInput) {
    setServerErrorCode(null);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { confirmPassword, ...payload } = data;
    try {
      const result = await portalApi.post<InvitedSignupResponse>(
        '/api/portal/signup-with-invitation',
        payload,
      );
      router.push(result.next ?? '/portal/onboarding');
    } catch (e) {
      if (e instanceof PortalApiError) {
        if (e.code === 'invitation_not_found' || e.code === 'invitation_expired') {
          setInvalidCode(true);
        } else {
          setServerErrorCode(e.code);
        }
      } else {
        setServerErrorCode('network_error');
      }
    }
  }

  // Show error card for invalid/expired code
  if (invalidCode) {
    return (
      <CenteredCardLayout icon="alertCircle" iconBg="var(--danger)" title={t('invited.invalidCode')}>
        <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--fg-muted)', margin: '0 0 22px' }}>
          {t('invited.invalidCodeBody')}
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
          {t('invited.backToLogin')}
        </Link>
      </CenteredCardLayout>
    );
  }

  function getErrorMessage(): string | null {
    if (!serverErrorCode) return null;
    switch (serverErrorCode) {
      case 'username_taken':
        return t('invited.errorUsernameTaken');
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
        {t('invited.heading')}
      </h2>
      <p style={{ margin: '0 0 20px', fontSize: 14, color: 'var(--fg-muted)', lineHeight: 1.5 }}>
        {t('invited.subheading')}
      </p>

      <div style={{ marginBottom: 16 }}>
        <Banner variant="info" icon="ticket">
          {t('invited.infoBanner')}
        </Banner>
      </div>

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
        {/* Hidden invitation code field */}
        <input type="hidden" {...register('invitationCode')} />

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

        <Button
          type="submit"
          variant="primary"
          size="lg"
          block
          loading={isSubmitting}
          disabled={isSubmitting}
        >
          {isSubmitting ? t('invited.continuing') : t('invited.continue')}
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
        <Link href="/portal/login" style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'none' }}>
          {t('invited.backToLogin')}
        </Link>
      </div>
    </SplitCardLayout>
  );
}
