'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Message } from 'primereact/message';
import { portalEmailSchema, type PortalEmailFormValues } from '@ga10/shared';
import { useTranslations } from 'next-intl';

export function LoginForm() {
  const t = useTranslations('accessPages');
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<PortalEmailFormValues>({
    resolver: zodResolver(portalEmailSchema),
    mode: 'onBlur',
  });

  function formatError(code?: string): string {
    if (code === 'rate_limited') return t('portalLogin.errors.rateLimited');
    if (code === 'invalid') return t('portalLogin.errors.invalid');
    return t('portalLogin.errors.generic');
  }

  async function onSubmit(data: PortalEmailFormValues) {
    setServerError(null);
    try {
      const res = await fetch('/api/auth/portal/magic-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: data.email }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setServerError(formatError((body as { error?: { code?: string } })?.error?.code));
        return;
      }
      setSent(true);
    } catch {
      setServerError(t('portalLogin.errors.connectionFailed'));
    }
  }

  if (sent) {
    return (
      <div
        className="rounded p-4 text-sm"
        style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#065f46' }}
        role="status"
      >
        {t('portalLogin.sentMessage')}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1">
        <label htmlFor="email" className="text-sm font-medium text-[var(--color-fg)]">{t('portalLogin.emailLabel')}</label>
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
        label={isSubmitting ? t('portalLogin.sending') : t('portalLogin.sendLink')}
        icon={isSubmitting ? 'pi pi-spin pi-spinner' : 'pi pi-envelope'}
        loading={isSubmitting}
        disabled={isSubmitting}
        className="w-full"
      />
    </form>
  );
}
