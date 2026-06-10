'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { portalForgotPasswordSchema, type PortalForgotPasswordInput } from '@ga10/shared';
import { portalApi } from '@/lib/api/portal-client';
import { CenteredCardLayout } from '@/components/portal/PortalAuthLayout';
import { Field, Input, Button } from '@/components/portal/ui';

export function ForgotPasswordForm() {
  const t = useTranslations('portal.auth');
  const [sent, setSent] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<PortalForgotPasswordInput>({
    resolver: zodResolver(portalForgotPasswordSchema),
    mode: 'onBlur',
  });

  async function onSubmit(data: PortalForgotPasswordInput) {
    try {
      await portalApi.post('/api/portal/forgot-password', data);
    } catch {
      // Always show success for enumeration safety (spec: server always 200)
    }
    setSent(true);
  }

  // Sent state — show confirmation regardless of result
  if (sent) {
    return (
      <CenteredCardLayout icon="mail" title={t('forgotPassword.sentHeading')}>
        <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--fg-muted)', margin: '0 0 22px' }}>
          {t('forgotPassword.sentBody')}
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
            background: 'transparent',
            border: '1px solid var(--border-strong)',
            color: 'var(--fg-secondary)',
            fontWeight: 600,
            fontSize: 15,
            textDecoration: 'none',
          }}
        >
          {t('forgotPassword.backToSignIn')}
        </Link>
      </CenteredCardLayout>
    );
  }

  return (
    <CenteredCardLayout icon="key" title={t('forgotPassword.heading')}>
      <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--fg-muted)', margin: '0 0 22px' }}>
        {t('forgotPassword.subheading')}
      </p>

      <form
        onSubmit={handleSubmit(onSubmit)}
        style={{ display: 'flex', flexDirection: 'column', gap: 14, textAlign: 'left' }}
        noValidate
      >
        <Field
          label={t('forgotPassword.email')}
          htmlFor="email"
          error={errors.email?.message}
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

        <Button
          type="submit"
          variant="primary"
          size="lg"
          block
          loading={isSubmitting}
          disabled={isSubmitting}
        >
          {isSubmitting ? t('forgotPassword.sending') : t('forgotPassword.sendLink')}
        </Button>
      </form>

      <div style={{ textAlign: 'center', marginTop: 8 }}>
        <Link
          href="/portal/login"
          style={{
            display: 'block',
            textAlign: 'center',
            padding: '0 22px',
            height: 48,
            lineHeight: '48px',
            borderRadius: 'var(--r-md)',
            background: 'transparent',
            border: '1px solid var(--border-strong)',
            color: 'var(--fg-secondary)',
            fontWeight: 600,
            fontSize: 15,
            textDecoration: 'none',
            marginTop: 8,
          }}
        >
          {t('forgotPassword.backToSignIn')}
        </Link>
      </div>
    </CenteredCardLayout>
  );
}
