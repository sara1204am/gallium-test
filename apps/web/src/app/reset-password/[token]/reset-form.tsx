'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from 'primereact/button';
import { Password } from 'primereact/password';
import { Message } from 'primereact/message';
import { resetPasswordSchema, type ResetPasswordFormValues } from '@ga10/shared';
import { resetPassword } from '@/lib/api/auth';
import { ApiError } from '@/lib/api/client';
import { useTranslations } from 'next-intl';

type TFn = ReturnType<typeof useTranslations<'accessPages'>>;

function formatError(e: unknown, t: TFn): string {
  const code = e instanceof ApiError ? e.code : 'unknown';
  const knownCodes = ['token_invalid', 'invalid'] as const;
  if (knownCodes.includes(code as typeof knownCodes[number])) {
    return t(`resetPassword.errors.${code as typeof knownCodes[number]}`);
  }
  return t('resetPassword.errors.generic', { code });
}

export function ResetForm({ token }: { token: string }) {
  const t = useTranslations('accessPages');
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    mode: 'onBlur',
  });

  async function onSubmit(data: ResetPasswordFormValues) {
    setServerError(null);
    try {
      await resetPassword({ token, password: data.password });
      router.push('/');
      router.refresh();
    } catch (e) {
      setServerError(formatError(e, t));
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1">
        <label htmlFor="password" className="text-sm font-medium text-[var(--color-fg)]">{t('resetPassword.newPasswordLabel')}</label>
        <Password
          inputId="password"
          autoComplete="new-password"
          toggleMask
          feedback={false}
          className="w-full"
          inputClassName="w-full"
          pt={{ root: { className: 'w-full' } }}
          {...register('password')}
        />
        <small className="text-[var(--color-muted)]">{t('resetPassword.passwordHint')}</small>
        {errors.password && <small className="text-[var(--color-danger)]">{errors.password.message}</small>}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="confirm" className="text-sm font-medium text-[var(--color-fg)]">{t('resetPassword.confirmPasswordLabel')}</label>
        <Password
          inputId="confirm"
          autoComplete="new-password"
          toggleMask
          feedback={false}
          className="w-full"
          inputClassName="w-full"
          pt={{ root: { className: 'w-full' } }}
          {...register('confirm')}
        />
        {errors.confirm && <small className="text-[var(--color-danger)]">{errors.confirm.message}</small>}
      </div>

      {serverError && (
        <Message severity="error" text={serverError} className="w-full justify-start" />
      )}

      <Button
        type="submit"
        label={isSubmitting ? t('resetPassword.resetting') : t('resetPassword.setPassword')}
        icon={isSubmitting ? 'pi pi-spin pi-spinner' : 'pi pi-lock'}
        loading={isSubmitting}
        disabled={isSubmitting}
        className="w-full"
      />
    </form>
  );
}
