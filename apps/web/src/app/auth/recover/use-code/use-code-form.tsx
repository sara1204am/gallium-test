'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError } from '@/lib/api/client';
import { redeemRecoveryCode } from '@/lib/api/recovery';
import { useTranslations } from 'next-intl';

type TFn = ReturnType<typeof useTranslations<'accessPages'>>;

function formatError(e: unknown, t: TFn): string {
  if (e instanceof ApiError) {
    if (e.code === 'invalid_credentials') return t('useCode.errors.invalid_credentials');
    if (e.code === 'invalid_code') return t('useCode.errors.invalid_code');
    if (e.code === 'no_codes_remaining') return t('useCode.errors.no_codes_remaining');
    if (e.code === 'rate_limited') return t('useCode.errors.rate_limited');
    if (e.code === 'account_disabled') return t('useCode.errors.account_disabled');
    return t('useCode.errors.generic', { code: e.code });
  }
  return e instanceof Error ? e.message : t('useCode.errors.unknown');
}

export function UseCodeForm() {
  const t = useTranslations('accessPages');
  const router = useRouter();
  const [email, setEmail] = useState('');
  // Recovery codes are 16-char base32 Crockford (no 0/O/1/I).
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalizedCode = code.toUpperCase().replace(/\s+/g, '');
  const codeReady = /^[A-Z0-9]{16}$/.test(normalizedCode);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await redeemRecoveryCode({ email, code: normalizedCode, password });
      router.push('/');
      router.refresh();
    } catch (e) {
      setError(formatError(e, t));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} style={styles.form}>
      <label style={styles.label}>
        {t('useCode.emailLabel')}
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          style={styles.input}
        />
      </label>
      <label style={styles.label}>
        {t('useCode.codeLabel')}
        <input
          type="text"
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="one-time-code"
          spellCheck={false}
          style={{ ...styles.input, fontFamily: 'ui-monospace, monospace', letterSpacing: 1 }}
        />
      </label>
      <label style={styles.label}>
        {t('useCode.passwordLabel')}
        <input
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          style={styles.input}
        />
      </label>
      {error && <div style={styles.error}>{error}</div>}
      <button type="submit" disabled={busy || !codeReady || !password || !email} style={styles.submit}>
        {busy ? t('useCode.verifying') : t('useCode.signIn')}
      </button>
    </form>
  );
}

const styles: Record<string, React.CSSProperties> = {
  form: { display: 'flex', flexDirection: 'column', gap: 12 },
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
