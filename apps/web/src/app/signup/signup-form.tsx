'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Password } from 'primereact/password';
import { Message } from 'primereact/message';
import { signupSchema, type SignupFormValues } from '@ga10/shared';
import { signup } from '@/lib/api/auth';
import { ApiError } from '@/lib/api/client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';

type TFn = ReturnType<typeof useTranslations<'accessPages'>>;

function formatError(e: unknown, t: TFn): string {
  const code = e instanceof ApiError ? e.code : 'unknown';
  const knownCodes = ['email_taken', 'rate_limited', 'invalid'] as const;
  if (knownCodes.includes(code as typeof knownCodes[number])) {
    return t(`signup.errors.${code as typeof knownCodes[number]}`);
  }
  return t('signup.errors.generic', { code });
}

export function SignupForm() {
  const t = useTranslations('accessPages');
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupFormValues>({
    resolver: zodResolver(signupSchema),
    mode: 'onBlur',
  });

  async function onSubmit(data: SignupFormValues) {
    setServerError(null);
    try {
      await signup({
        email: data.email,
        password: data.password,
        firstName: data.firstName || undefined,
        lastName: data.lastName || undefined,
      });
      router.push('/consent?next=/');
      router.refresh();
    } catch (e) {
      setServerError(formatError(e, t));
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="firstName" className="text-sm font-medium text-[var(--color-fg)]">{t('signup.firstNameLabel')}</label>
          <InputText
            id="firstName"
            autoComplete="given-name"
            className={`w-full${errors.firstName ? ' p-invalid' : ''}`}
            {...register('firstName')}
          />
          {errors.firstName && <small className="text-[var(--color-danger)]">{errors.firstName.message}</small>}
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="lastName" className="text-sm font-medium text-[var(--color-fg)]">{t('signup.lastNameLabel')}</label>
          <InputText
            id="lastName"
            autoComplete="family-name"
            className={`w-full${errors.lastName ? ' p-invalid' : ''}`}
            {...register('lastName')}
          />
          {errors.lastName && <small className="text-[var(--color-danger)]">{errors.lastName.message}</small>}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="email" className="text-sm font-medium text-[var(--color-fg)]">{t('signup.emailLabel')}</label>
        <InputText
          id="email"
          type="email"
          autoComplete="email"
          className={`w-full${errors.email ? ' p-invalid' : ''}`}
          {...register('email')}
        />
        {errors.email && <small className="text-[var(--color-danger)]">{errors.email.message}</small>}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="password" className="text-sm font-medium text-[var(--color-fg)]">{t('signup.passwordLabel')}</label>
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
        <small className="text-[var(--color-muted)]">{t('signup.passwordHint')}</small>
        {errors.password && <small className="text-[var(--color-danger)]">{errors.password.message}</small>}
      </div>

      {serverError && (
        <Message severity="error" text={serverError} className="w-full justify-start" />
      )}

      <Button
        type="submit"
        label={isSubmitting ? t('signup.creating') : t('signup.createAccount')}
        icon={isSubmitting ? 'pi pi-spin pi-spinner' : 'pi pi-user-plus'}
        loading={isSubmitting}
        disabled={isSubmitting}
        className="w-full mt-1"
      />

      <p className="text-center text-sm text-[var(--color-muted)] mt-2">
        {t('signup.alreadyHaveAccount')}{' '}
        <Link href="/login" className="hover:underline">{t('signup.signIn')}</Link>.
      </p>
    </form>
  );
}
