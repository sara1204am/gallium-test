'use client';

import { useState, type FormEvent } from 'react';
import { ApiError } from '@/lib/api/client';
import { requestRecoveryLink } from '@/lib/api/recovery';
import { useTranslations } from 'next-intl';

export function RecoverForm() {
  const t = useTranslations('accessPages');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<'idle' | 'sent' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await requestRecoveryLink(email);
      setOutcome('sent');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'rate_limited') {
        setError(t('recover.errors.rateLimited'));
      } else {
        setError(e instanceof Error ? e.message : t('recover.errors.unknown'));
      }
      setOutcome('error');
    } finally {
      setBusy(false);
    }
  }

  if (outcome === 'sent') {
    return (
      <div style={styles.success}>
        {t.rich('recover.sentMessage', {
          email,
          strong: (chunks) => <strong>{chunks}</strong>,
        })}
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} style={styles.form}>
      <label style={styles.label}>
        {t('recover.emailLabel')}
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          style={styles.input}
        />
      </label>
      {error && <div style={styles.error}>{error}</div>}
      <button type="submit" disabled={busy || !email} style={styles.submit}>
        {busy ? t('recover.sending') : t('recover.sendLink')}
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
  },
  success: {
    background: '#ecfdf5',
    border: '1px solid #a7f3d0',
    color: '#065f46',
    borderRadius: 'var(--radius)',
    padding: 12,
    fontSize: 14,
  },
};
