'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Message } from 'primereact/message';
import { forgotPasswordSchema, type ForgotPasswordFormValues } from '@ga10/shared';
import { forgotPassword } from '@/lib/api/auth';
import { ApiError } from '@/lib/api/client';
import { useTranslations } from 'next-intl';

export function ForgotForm() {
  const t = useTranslations('accessPages');
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    mode: 'onBlur',
  });

  async function onSubmit(data: ForgotPasswordFormValues) {
    setServerError(null);
    try {
      await forgotPassword(data.email);
      setSent(true);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'unknown';
      if (code === 'rate_limited') {
        setServerError(t('forgotPassword.errors.rateLimited'));
      } else {
        setSent(true);
      }
    }
  }

  if (sent) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm leading-relaxed text-[var(--color-fg)]">
          {t('forgotPassword.sentMessage')}
        </p>
        <p className="text-center text-sm text-[var(--color-muted)]">
          <Link href="/login" className="hover:underline">{t('forgotPassword.backToSignIn')}</Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1">
        <label htmlFor="email" className="text-sm font-medium text-[var(--color-fg)]">{t('forgotPassword.emailLabel')}</label>
        <InputText
          id="email"
          type="email"
          autoComplete="email"
          className={`w-full${errors.email ? ' p-invalid' : ''}`}
          {...register('email')}
        />
        {errors.email && <small className="text-[var(--color-danger)]">{errors.email.message}</small>}
      </div>

      {serverError && (
        <Message severity="error" text={serverError} className="w-full justify-start" />
      )}

      <Button
        type="submit"
        label={isSubmitting ? t('forgotPassword.sending') : t('forgotPassword.sendLink')}
        icon={isSubmitting ? 'pi pi-spin pi-spinner' : 'pi pi-envelope'}
        loading={isSubmitting}
        disabled={isSubmitting}
        className="w-full"
      />

      <p className="text-center text-sm text-[var(--color-muted)]">
        <Link href="/login" className="hover:underline">{t('forgotPassword.backToSignIn')}</Link>
      </p>
    </form>
  );
}
