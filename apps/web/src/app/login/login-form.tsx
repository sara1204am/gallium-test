'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { loginSchema, type LoginFormValues } from '@ga10/shared';
import { ApiError, login, logout, me, type AuthUser } from '@/lib/api/auth';
import { useConnectivityStore } from '@/store/connectivityStore';
import { loginWithPasskey } from '@/lib/api/passkey';
import { useToast } from '@/context/ToastContext';
import {
  AuthField,
  AuthAlreadyLoggedInBanner,
  AuthSuccess,
  Banner,
  Icon,
  OrDivider,
  PasskeyButton,
  PasswordField,
  ProgressBar,
  RememberMe,
  SubmitButton,
  useLoginConfig,
  useRateCountdown,
} from '@/components/auth';

type ServerKind = 'invalid_credentials' | 'account_disabled' | 'rate_limited' | 'network_error';
type PasskeyMsg = { kind: 'info' } | { kind: 'credential_unknown' };

export function LoginForm() {
  const t = useTranslations('accessPages');
  const tSession = useTranslations('auth.session');
  const toast = useToast();
  const router = useRouter();
  const search = useSearchParams();
  const next = sanitizeNext(search.get('next'));
  // Persistent banner: when the user lands on /login with `?reason=session_expired`
  // (set by `redirectOnUnauthorized` after a silent-refresh failure, or by the
  // <SessionExpiredModal/> "Sign in again" button), explain why they're here
  // so they don't think it's a bug. Lives until they sign in successfully
  // (the URL is replaced on navigation) or until they refresh (the URL
  // changes and the search param is gone). We intentionally do NOT clear
  // the param on form interaction — the message should stay visible.
  const sessionExpired = search.get('reason') === 'session_expired';
  const { showPasskey, showForgot, showRemember, showBeneficiary } = useLoginConfig();

  const [remember, setRemember] = useState(false);
  const [server, setServer] = useState<{ kind: ServerKind } | null>(null);
  const [passkeyMsg, setPasskeyMsg] = useState<PasskeyMsg | null>(null);
  const [pkBusy, setPkBusy] = useState(false);
  const [shake, setShake] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [already, setAlready] = useState<AuthUser | null>(null);
  const [pulse, setPulse] = useState(true);

  const {
    register,
    handleSubmit,
    trigger,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    // Dev convenience: prefill the seeded super_admin so /admin/system-settings
    // is one click away. Never prefilled in production builds.
    defaultValues: {
      email: process.env.NODE_ENV === 'production' ? '' : 'super_admin@example.com',
      password: '',
    },
  });

  // One-shot CTA pulse for the first 1.7s after mount.
  useEffect(() => {
    const id = setTimeout(() => setPulse(false), 1700);
    return () => clearTimeout(id);
  }, []);

  // Detect an existing session so we can offer the "already signed in" banner.
  useEffect(() => {
    let active = true;
    // If the connectivity store already knows the session is dead (the user
    // was just auto-logged-out elsewhere and bounced here), don't bother
    // probing — the server-side cookie wipe from /api/auth/refresh will
    // also invalidate the access token, but the store is the single source
    // of truth in the meantime.
    if (useConnectivityStore.getState().status === 'session_expired') {
      return;
    }
    me()
      .then((r) => {
        if (active) setAlready(r.user);
      })
      .catch(() => {
        /* unauthenticated — no banner */
      });
    return () => {
      active = false;
    };
  }, []);

  const rate = useRateCountdown(server?.kind === 'rate_limited', 45);

  function fireError(kind: ServerKind) {
    setServer({ kind });
    setShake(true);
    setTimeout(() => setShake(false), 260);
  }

  async function onSubmit(data: LoginFormValues) {
    setServer(null);
    setPasskeyMsg(null);
    try {
      await login(data);
      setSignedIn(true);
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.code === 'invalid_credentials') {
          fireError('invalid_credentials');
          toast.error(t('login.signInFailed'), t('login.banner.invalidCredentials'));
        } else if (e.code === 'account_disabled') {
          fireError('account_disabled');
          toast.error(t('login.banner.accountDisabledTitle'), t('login.banner.accountDisabledBody'));
        } else if (e.code === 'rate_limited') {
          fireError('rate_limited');
        } else {
          fireError('network_error');
          toast.error(t('login.signInFailed'), t('login.errors.generic', { code: e.code }));
        }
      } else {
        fireError('network_error');
        toast.error(t('login.signInFailed'), t('login.banner.networkErrorTitle'));
      }
    }
  }

  async function onPasskey() {
    const ok = await trigger('email');
    if (!ok) return;
    setServer(null);
    setPasskeyMsg(null);
    setPkBusy(true);
    try {
      await loginWithPasskey(getValues('email'));
      setSignedIn(true);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'NotAllowedError') {
        setPasskeyMsg({ kind: 'info' });
      } else if (e instanceof ApiError && (e.code === 'credential_unknown' || e.code === 'invalid')) {
        setPasskeyMsg({ kind: 'credential_unknown' });
      } else {
        fireError('network_error');
        toast.error(t('login.signInFailed'), t('login.banner.networkErrorTitle'));
      }
    } finally {
      setPkBusy(false);
    }
  }

  if (signedIn) {
    return (
      <AuthSuccess
        title={t('login.successTitle')}
        body={t('login.successBody')}
        autoRedirect={3}
        onRedirect={() => {
          router.push(next as never);
          router.refresh();
        }}
        redirectingText={(s) => t('login.redirecting', { seconds: s })}
      />
    );
  }

  const emailField = register('email');
  const pwField = register('password');

  return (
    <>
      <ProgressBar active={isSubmitting} label={t('login.loading')} />

      {sessionExpired && (
        <Banner kind="warning" title={tSession('expiredTitle')}>
          {tSession('expiredMessage')}
        </Banner>
      )}

      {already && (
        <AuthAlreadyLoggedInBanner
          email={already.email}
          message={t.rich('login.already.message', {
            email: already.email,
            b: (chunks) => <b>{chunks}</b>,
          })}
          dashboardLabel={t('login.already.dashboard')}
          signOutLabel={t('login.already.signOut')}
          onDashboard={() => {
            router.push('/');
            router.refresh();
          }}
          onSignOut={async () => {
            try {
              await logout();
              setAlready(null);
              toast.success(t('login.already.signedOutTitle'), t('login.already.signedOutBody'));
            } catch {
              /* ignore */
            }
          }}
        />
      )}

      <div className="auth-heading">
        <h1 className="auth-title hero">{t('login.title')}</h1>
        <p className="auth-subtitle">{t('login.subtitle')}</p>
      </div>

      <form
        className={`auth-form${shake ? ' shake' : ''}`}
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        style={{ marginTop: 26 }}
      >
        {server?.kind === 'invalid_credentials' && (
          <Banner kind="error">{t('login.banner.invalidCredentials')}</Banner>
        )}
        {server?.kind === 'account_disabled' && (
          <Banner kind="error" title={t('login.banner.accountDisabledTitle')}>
            {t('login.banner.accountDisabledBody')}
          </Banner>
        )}
        {server?.kind === 'network_error' && (
          <Banner kind="error" title={t('login.banner.networkErrorTitle')}>
            {t('login.banner.networkErrorBody')}
          </Banner>
        )}
        {server?.kind === 'rate_limited' && (
          <Banner
            kind="warning"
            title={t('login.banner.rateLimitedTitle')}
            cta={
              <Link className="link" href="/forgot-password">
                {t('login.banner.resetInstead')}
              </Link>
            }
          >
            {rate.disabled
              ? t.rich('login.banner.rateLimitedTry', { time: rate.label, b: (c) => <b>{c}</b> })
              : t('login.banner.rateLimitedNow')}
          </Banner>
        )}
        {passkeyMsg?.kind === 'info' && <Banner kind="info">{t('login.passkey.cancelled')}</Banner>}
        {passkeyMsg?.kind === 'credential_unknown' && (
          <Banner
            kind="error"
            title={t('login.passkey.unknownTitle')}
            cta={
              <Link className="link" href="/auth/recover">
                {t('login.passkey.setupCta')}
              </Link>
            }
          >
            {t('login.passkey.unknownBody')}
          </Banner>
        )}

        <AuthField
          id="login-email"
          label={t('login.emailLabel')}
          icon="envelope"
          type="email"
          inputMode="email"
          autoComplete="username webauthn"
          placeholder={t('login.emailPlaceholder')}
          autoFocus
          error={errors.email?.message}
          {...emailField}
        />

        <PasswordField
          id="login-pw"
          label={t('login.passwordLabel')}
          labelAside={
            showForgot ? (
              <Link className="link" href="/forgot-password">
                {t('login.forgotShort')}
              </Link>
            ) : undefined
          }
          autoComplete="current-password"
          placeholder="••••••••••••"
          showLabel={t('login.showPassword')}
          hideLabel={t('login.hidePassword')}
          error={errors.password?.message}
          {...pwField}
        />

        {showRemember && (
          <div className="field-aside-row">
            <RememberMe checked={remember} onChange={setRemember} label={t('login.rememberMe')} />
          </div>
        )}

        <SubmitButton loading={isSubmitting} loadingLabel={t('login.signingIn')} disabled={rate.disabled} pulse={pulse}>
          {t('login.signIn')}
        </SubmitButton>

        {showPasskey && (
          <>
            <OrDivider label={t('login.or')} />
            <PasskeyButton loading={pkBusy} loadingLabel={t('login.waitingDevice')} disabled={isSubmitting} onClick={onPasskey}>
              {t('login.signInPasskey')}
            </PasskeyButton>

            <p className="auth-footrow" style={{ marginTop: 2 }}>
              <Link className="muted-link" href="/auth/recover">
                {t('login.lostPasskey')}
              </Link>
            </p>
          </>
        )}
      </form>

      {showBeneficiary && (
        <div className="beneficiary-link">
          {t('login.beneficiaryQuestion')}
          <Link className="link" href="/portal/login">
            {t('login.beneficiarySignIn')} <Icon name="arrowRight" size={13} />
          </Link>
        </div>
      )}
    </>
  );
}

function sanitizeNext(raw: string | null): string {
  if (!raw) return '/';
  if (!raw.startsWith('/')) return '/';
  if (raw.startsWith('//')) return '/';
  if (raw.startsWith('/\\')) return '/';
  return raw;
}
