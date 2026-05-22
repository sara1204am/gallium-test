'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Password } from 'primereact/password';
import { Message } from 'primereact/message';
import { loginSchema, type LoginFormValues } from '@ga10/shared';
import { login } from '@/lib/api/auth';
import { ApiError } from '@/lib/api/client';
import { loginWithPasskey } from '@/lib/api/passkey';
import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';

export function LoginForm() {
  const t = useTranslations('accessPages');
  const router = useRouter();
  const search = useSearchParams();
  const next = sanitizeNext(search.get('next'));

  const [mounted, setMounted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [passkeyBusy, setPasskeyBusy] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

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

  if (!mounted) {
    return (
      <div className="flex flex-col gap-4 items-center justify-center py-10">
        <i className="pi pi-spin pi-spinner text-3xl text-[var(--color-primary)]" />
        <p className="text-sm text-[var(--color-muted)]">{t('login.loading')}</p>
      </div>
    );
  }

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
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="email" className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
          {t('login.emailLabel')}
        </label>
        {/* Relative wrapper so we can absolutely-position the icon inside the input */}
        <div className="relative">
          <i className="pi pi-envelope absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-muted)] text-sm pointer-events-none z-10" />
          <InputText
            id="email"
            type="email"
            autoComplete="username webauthn"
            className={`w-full h-11 pl-10 pr-3 ${errors.email ? 'p-invalid' : ''}`}
            {...register('email')}
          />
        </div>
        {errors.email && <small className="text-[var(--color-danger)] text-xs font-medium mt-1">{errors.email.message}</small>}
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex justify-between items-center">
          <label htmlFor="password" className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
            {t('login.passwordLabel')}
          </label>
        </div>
        {/* Relative wrapper for lock icon on the left */}
        <div className="relative">
          <i className="pi pi-lock absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-muted)] text-sm pointer-events-none z-10" />
          <Password
            inputId="password"
            autoComplete="current-password"
            feedback={false}
            toggleMask
            className="w-full"
            inputClassName="w-full h-11 pl-10 pr-10"
            pt={{ 
              root: { className: 'w-full', style: { display: 'block' } },
              showIcon: { 'aria-label': 'Show', className: 'text-[var(--color-muted)] cursor-pointer' },
              hideIcon: { 'aria-label': 'Hide', className: 'text-[var(--color-muted)] cursor-pointer' }
            }}
            name={passwordField.name}
            onChange={passwordField.onChange}
            onBlur={passwordField.onBlur}
            inputRef={passwordField.ref}
          />
        </div>
        {errors.password && <small className="text-[var(--color-danger)] text-xs font-medium mt-1">{errors.password.message}</small>}
      </div>

      {serverError && (
        <div role="alert" className="w-full mt-1">
          <Message severity="error" text={serverError} className="w-full justify-start rounded-lg border border-[var(--color-danger)]/10" />
        </div>
      )}

      <Button
        type="submit"
        label={isSubmitting ? t('login.signingIn') : t('login.signIn')}
        icon={isSubmitting ? 'pi pi-spin pi-spinner' : 'pi pi-arrow-right'}
        loading={isSubmitting}
        disabled={busy}
        className="w-full h-11 bg-[var(--color-primary)] text-[var(--color-primary-fg)] font-bold rounded-xl shadow-md hover:brightness-110 active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none transition-all duration-200 flex items-center justify-center gap-2 mt-1"
      />

      {/* OR divider — pill chip style matching the reference image */}
      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-[var(--color-border)]" />
        <span className="mx-3 px-3 py-0.5 rounded-full border border-[var(--color-border)] text-[11px] font-semibold uppercase tracking-widest text-[var(--color-muted)] bg-white dark:bg-[var(--color-surface)] select-none">
          {t('login.or')}
        </span>
        <div className="flex-grow border-t border-[var(--color-border)]" />
      </div>

      <Button
        type="button"
        label={passkeyBusy ? t('login.waitingDevice') : t('login.signInPasskey')}
        icon={passkeyBusy ? 'pi pi-spin pi-spinner' : 'pi pi-key'}
        loading={passkeyBusy}
        disabled={busy}
        className="w-full h-11 font-semibold rounded-xl border border-[var(--color-border)] text-[var(--color-fg)] bg-transparent hover:bg-[var(--color-surface-raised)] active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none transition-all duration-200 flex items-center justify-center gap-2"
        onClick={onPasskey}
      />

      <p className="text-center text-xs text-[var(--color-muted)] mt-2 flex items-center justify-center gap-2">
        <Link href="/forgot-password" className="text-[var(--color-primary)] hover:underline transition-colors duration-200">{t('login.forgotPassword')}</Link>
        <span className="text-[var(--color-border)] select-none">·</span>
        <Link href="/auth/recover" className="text-[var(--color-primary)] hover:underline transition-colors duration-200">{t('login.lostPasskey')}</Link>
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
