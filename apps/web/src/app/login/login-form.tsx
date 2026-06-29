'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { loginSchema, type LoginFormValues } from '@ga10/shared';
import { ApiError, login, logout, me, type AuthUser } from '@/lib/api/auth';
import { getCsrfToken } from '@/lib/api/client';
import { useConnectivityStore } from '@/store/connectivityStore';
import { clearSessionExpired } from '@/lib/auth/session-expired';
import { postSessionStarted } from '@/lib/auth/session-channel';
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
  // Persistent banner explaining WHY the user landed on /login, keyed off
  // `?reason=` (set by `redirectOnUnauthorized`, the idle-timeout, the force
  // -logout handler, or the <SessionExpiredModal/> "Sign in again" button).
  // Each cause gets its own copy so the user understands the eviction instead
  // of thinking it's a bug. Lives until they sign in successfully (the URL is
  // replaced on navigation) or refresh (the param is gone). We intentionally do
  // NOT clear the param on form interaction — the message should stay visible.
  const reason = search.get('reason');
  const reasonBanner =
    reason === 'idle'
      ? { kind: 'warning' as const, title: tSession('idleTitle'), body: tSession('idleMessage') }
      : reason === 'force_logout'
        ? { kind: 'error' as const, title: tSession('forceLogoutTitle'), body: tSession('forceLogoutMessage') }
        : reason === 'session_expired'
          ? { kind: 'warning' as const, title: tSession('expiredTitle'), body: tSession('expiredMessage') }
          : null;
  // Stable boolean so the probe effect below can depend on it without
  // re-firing every render (`reasonBanner` is a fresh object literal each time).
  const hasReasonBanner = reasonBanner !== null;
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
      email: process.env.NODE_ENV === 'production' ? '' : 'superadmin@ga10.com',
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
    // Eviction in progress (a `?reason=` banner is showing): never probe and
    // never offer the "already signed in" panel — it would contradict the
    // expiry/idle/force-logout banner. The eviction wins; force a re-login.
    // This is the reliable guard: `redirectOnUnauthorized` does a hard
    // `window.location.replace`, which resets the Zustand store back to
    // `online`, so the store check below can't be relied on after a redirect.
    if (hasReasonBanner) {
      return;
    }
    // If the connectivity store already knows the session is dead (the user
    // was just auto-logged-out elsewhere and bounced here), don't bother
    // probing — the server-side cookie wipe from /api/auth/refresh will
    // also invalidate the access token, but the store is the single source
    // of truth in the meantime.
    if (useConnectivityStore.getState().status === 'session_expired') {
      return;
    }
    // No session indicator cookie => the visitor is logged out. Skip the probe
    // entirely so a fresh /login visit doesn't fire `GET /api/auth/me` and log
    // an unsuppressable "401 (Unauthorized)" in the browser console. The CSRF
    // cookie (`ga10_csrf`) is client-readable and only set after login, so its
    // presence is a reliable "might have a session" gate.
    if (getCsrfToken() === null) {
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
  }, [hasReasonBanner]);

  const rate = useRateCountdown(server?.kind === 'rate_limited', 45);

  function fireError(kind: ServerKind) {
    setServer({ kind });
    setShake(true);
    setTimeout(() => setShake(false), 260);
  }

  // A fresh sign-in clears any stale `session_expired` connectivity state (the
  // reconciler preserves it and would otherwise keep blocking online/offline
  // transitions) and tells sibling tabs (AUTH-008) to drop their expired modal.
  function onLoginSuccess() {
    clearSessionExpired();
    postSessionStarted();
  }

  async function onSubmit(data: LoginFormValues) {
    setServer(null);
    setPasskeyMsg(null);
    try {
      await login(data);
      onLoginSuccess();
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
      onLoginSuccess();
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

      {reasonBanner && (
        <Banner kind={reasonBanner.kind} title={reasonBanner.title}>
          {reasonBanner.body}
        </Banner>
      )}

      {already && !hasReasonBanner && (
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
          </>
        )}

        {(showForgot || showPasskey) && (
          <div className="auth-help">
            <span className="auth-help-lead">{t('login.troubleSigningIn')}</span>
            <span className="auth-help-links">
              {showForgot && (
                <Link className="link" href="/forgot-password">
                  {t('login.forgotPassword')}
                </Link>
              )}
              {showPasskey && (
                <Link className="muted-link" href="/auth/recover">
                  {t('login.lostPasskey')}
                </Link>
              )}
            </span>
          </div>
        )}
      </form>

      {showBeneficiary && (
        <div className="beneficiary-link">
          <span>{t('login.beneficiaryQuestion')}</span>
          <Link className="link beneficiary-cta" href="/portal/login">
            {t('login.beneficiaryPortalLink')} <Icon name="arrowRight" size={14} />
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
