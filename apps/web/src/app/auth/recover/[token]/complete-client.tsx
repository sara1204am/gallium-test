'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError } from '@/lib/api/client';
import { completeRecovery, verifyRecoveryToken, type VerifyTokenResult } from '@/lib/api/recovery';
import { useTranslations } from 'next-intl';

type State =
  | { phase: 'verifying' }
  | { phase: 'invalid'; reason: string }
  | { phase: 'ready'; user: VerifyTokenResult }
  | { phase: 'done'; revoked: number };

export function CompleteRecoveryClient({ token }: { token: string }) {
  const t = useTranslations('accessPages');
  const router = useRouter();
  const [state, setState] = useState<State>({ phase: 'verifying' });
  const [password, setPassword] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    verifyRecoveryToken(token)
      .then((user) => {
        if (!cancelled) setState({ phase: 'ready', user });
      })
      .catch((e) => {
        if (cancelled) return;
        setState({ phase: 'invalid', reason: reasonFor(e, t) });
      });
    return () => {
      cancelled = true;
    };
  }, [token, t]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (state.phase !== 'ready') return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await completeRecovery({ token, password });
      setState({ phase: 'done', revoked: result.revokedPasskeyCount });
      // Server returned a new session via cookies. Push to security so the
      // user can enroll a fresh passkey immediately.
      setTimeout(() => router.push('/settings/security'), 1500);
    } catch (e) {
      setSubmitError(formatSubmitError(e, t));
      setSubmitting(false);
    }
  }

  if (state.phase === 'verifying') {
    return (
      <>
        <h1 style={styles.title}>{t('recoverComplete.verifyingTitle')}</h1>
        <p style={styles.muted}>{t('recoverComplete.verifyingBody')}</p>
      </>
    );
  }

  if (state.phase === 'invalid') {
    return (
      <>
        <h1 style={styles.title}>{t('recoverComplete.invalidTitle')}</h1>
        <p style={styles.error}>{state.reason}</p>
        <p style={styles.muted}>
          <Link href="/auth/recover">{t('recoverComplete.requestNewLink')}</Link>{' · '}
          <Link href="/login">{t('recoverComplete.backToSignIn')}</Link>
        </p>
      </>
    );
  }

  if (state.phase === 'done') {
    return (
      <>
        <h1 style={styles.title}>{t('recoverComplete.doneTitle')}</h1>
        <p style={styles.muted}>
          {t('recoverComplete.doneBody', { count: state.revoked })}
        </p>
        <p style={styles.muted}>{t('recoverComplete.redirecting')}</p>
      </>
    );
  }

  return (
    <>
      <h1 style={styles.title}>{t('recoverComplete.confirmTitle')}</h1>
      <p style={styles.muted}>
        {t.rich('recoverComplete.confirmBody', {
          email: state.user.email,
          strong: (chunks) => <strong>{chunks}</strong>,
        })}
      </p>
      <form onSubmit={onSubmit} style={styles.form}>
        <label style={styles.label}>
          {t('recoverComplete.passwordLabel')}
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            style={styles.input}
          />
        </label>
        {submitError && <div style={styles.error}>{submitError}</div>}
        <button type="submit" disabled={submitting || !password} style={styles.submit}>
          {submitting ? t('recoverComplete.revoking') : t('recoverComplete.confirmRecovery')}
        </button>
      </form>
    </>
  );
}

type TFn = ReturnType<typeof useTranslations<'accessPages'>>;

function reasonFor(e: unknown, t: TFn): string {
  if (e instanceof ApiError) {
    if (e.code === 'recovery_token_expired') return t('recoverComplete.errors.tokenExpired');
    if (e.code === 'recovery_token_invalid') return t('recoverComplete.errors.tokenInvalid');
    if (e.code === 'rate_limited') return t('recoverComplete.errors.rateLimited');
    return t('recoverComplete.errors.cannotVerify', { code: e.code });
  }
  return e instanceof Error ? e.message : t('recoverComplete.errors.unknown');
}

function formatSubmitError(e: unknown, t: TFn): string {
  if (e instanceof ApiError) {
    if (e.code === 'invalid_credentials') return t('recoverComplete.errors.wrongPassword');
    if (e.code === 'recovery_token_consumed') return t('recoverComplete.errors.tokenConsumed');
    if (e.code === 'recovery_token_expired') return t('recoverComplete.errors.tokenExpiredSubmit');
    if (e.code === 'account_disabled') return t('recoverComplete.errors.accountDisabled');
    return t('recoverComplete.errors.recoveryFailed', { code: e.code });
  }
  return e instanceof Error ? e.message : t('recoverComplete.errors.unknown');
}

const styles: Record<string, React.CSSProperties> = {
  title: { margin: 0, fontSize: 20, fontWeight: 600 },
  muted: { margin: 0, color: 'var(--color-muted)', fontSize: 14 },
  form: { display: 'flex', flexDirection: 'column', gap: 12, marginTop: 4 },
  label: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14, color: 'var(--color-muted)' },
  input: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '8px 10px',
    fontSize: 14,
  },
  submit: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '10px 12px',
    fontSize: 14,
    fontWeight: 500,
  },
  error: {
    background: '#fef2f2',
    border: '1px solid #fecaca',
    color: 'var(--color-danger)',
    borderRadius: 'var(--radius)',
    padding: '8px 10px',
    fontSize: 13,
    margin: 0,
  },
};
