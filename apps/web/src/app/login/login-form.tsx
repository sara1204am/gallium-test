'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Password } from 'primereact/password';
import { Divider } from 'primereact/divider';
import { Message } from 'primereact/message';
import { loginSchema, type LoginFormValues } from '@ga10/shared';
import { login } from '@/lib/api/auth';
import { ApiError } from '@/lib/api/client';
import { loginWithPasskey } from '@/lib/api/passkey';
import { useState } from 'react';
import { useTranslations } from 'next-intl';

export function LoginForm() {
  const t = useTranslations('accessPages');
  const router = useRouter();
  const search = useSearchParams();
  const next = sanitizeNext(search.get('next'));

  const [serverError, setServerError] = useState<string | null>(null);
  const [passkeyBusy, setPasskeyBusy] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: 'admin@ga10.local', password: '' },
  });

  const emailValue = watch('email');

  // PrimeReact <Password> is a composite component: its forwarded `ref` is an
  // imperative handle, not the <input>. Spreading `register('password')` —
  // which includes `ref` — routes RHF's ref to that handle, so RHF never sees
  // the field's value and reports "Password is required" even when filled.
  // Route the ref to the real input via `inputRef`; pass the rest explicitly.
  const passwordField = register('password');

  async function onSubmit(data: LoginFormValues) {
    setServerError(null);
    try {
      await login(data);
      router.push(next as never);
      router.refresh();
    } catch (e) {
      setServerError(formatError(e, t));
    }
  }

  async function onPasskey() {
    if (!emailValue) {
      setServerError(t('login.errors.emailFirst'));
      return;
    }
    setPasskeyBusy(true);
    setServerError(null);
    try {
      await loginWithPasskey(emailValue);
      router.push(next as never);
      router.refresh();
    } catch (e) {
      setServerError(formatPasskeyError(e, t));
      setPasskeyBusy(false);
    }
  }

  const busy = isSubmitting || passkeyBusy;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1">
        <label htmlFor="email" className="text-sm font-medium text-[var(--color-fg)]">{t('login.emailLabel')}</label>
        <InputText
          id="email"
          type="email"
          autoComplete="username webauthn"
          className={`w-full${errors.email ? ' p-invalid' : ''}`}
          {...register('email')}
        />
        {errors.email && <small className="text-[var(--color-danger)]">{errors.email.message}</small>}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="password" className="text-sm font-medium text-[var(--color-fg)]">{t('login.passwordLabel')}</label>
        <Password
          inputId="password"
          autoComplete="current-password"
          feedback={false}
          toggleMask
          className="w-full"
          inputClassName="w-full"
          pt={{ root: { className: 'w-full' } }}
          name={passwordField.name}
          onChange={passwordField.onChange}
          onBlur={passwordField.onBlur}
          inputRef={passwordField.ref}
        />
        {errors.password && <small className="text-[var(--color-danger)]">{errors.password.message}</small>}
      </div>

      {serverError && (
        <Message severity="error" text={serverError} className="w-full justify-start" />
      )}

      <Button
        type="submit"
        label={isSubmitting ? t('login.signingIn') : t('login.signIn')}
        icon={isSubmitting ? 'pi pi-spin pi-spinner' : 'pi pi-sign-in'}
        loading={isSubmitting}
        disabled={busy}
        className="w-full mt-1"
      />

      <Divider align="center">
        <span className="text-xs text-[var(--color-muted)]">{t('login.or')}</span>
      </Divider>

      <Button
        type="button"
        label={passkeyBusy ? t('login.waitingDevice') : t('login.signInPasskey')}
        icon={passkeyBusy ? 'pi pi-spin pi-spinner' : 'pi pi-key'}
        loading={passkeyBusy}
        disabled={busy}
        outlined
        className="w-full"
        onClick={onPasskey}
      />

      <p className="text-center text-sm text-[var(--color-muted)] mt-2">
        <Link href="/forgot-password" className="hover:underline">{t('login.forgotPassword')}</Link>
        {' · '}
        <Link href="/auth/recover" className="hover:underline">{t('login.lostPasskey')}</Link>
      </p>
    </form>
  );
}

function sanitizeNext(raw: string | null): string {
  if (!raw) return '/';
  if (!raw.startsWith('/')) return '/';
  if (raw.startsWith('//')) return '/';
  if (raw.startsWith('/\\')) return '/';
  return raw;
}

type TFn = ReturnType<typeof useTranslations<'accessPages'>>;

function formatError(e: unknown, t: TFn): string {
  const code = e instanceof ApiError ? e.code : 'unknown';
  const knownCodes = ['invalid_credentials', 'account_disabled', 'rate_limited', 'invalid', 'credential_unknown', 'challenge_expired'] as const;
  if (knownCodes.includes(code as typeof knownCodes[number])) {
    return t(`login.errors.${code as typeof knownCodes[number]}`);
  }
  return t('login.errors.generic', { code });
}

function formatPasskeyError(e: unknown, t: TFn): string {
  if (e instanceof DOMException && e.name === 'NotAllowedError') {
    return t('login.errors.passkeyCancelled');
  }
  return formatError(e, t);
}
