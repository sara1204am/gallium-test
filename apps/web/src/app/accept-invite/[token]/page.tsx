'use client';

import { useState, type FormEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { acceptInvitation } from '@/lib/api/admin-user';
import { ApiError } from '@/lib/api/client';
import { useTranslations } from 'next-intl';

type TFn = ReturnType<typeof useTranslations<'accessPages'>>;

function formatError(e: unknown, t: TFn): string {
  if (e instanceof ApiError) {
    if (e.code === 'invite_invalid') return t('acceptInvite.errors.invite_invalid');
    if (e.code === 'email_already_registered') return t('acceptInvite.errors.email_already_registered');
    if (e.code === 'invalid') return t('acceptInvite.errors.invalid');
    return t('acceptInvite.errors.generic', { code: e.code, status: e.status });
  }
  return e instanceof Error ? e.message : t('acceptInvite.errors.unknown');
}

export default function AcceptInvitePage() {
  const t = useTranslations('accessPages');
  const { token } = useParams<{ token: string }>();
  const router = useRouter();

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError(t('acceptInvite.errors.passwordMismatch'));
      return;
    }

    setSubmitting(true);
    try {
      await acceptInvitation({ token, firstName, lastName, password });
      router.push('/');
    } catch (e) {
      setError(formatError(e, t));
      setSubmitting(false);
    }
  }

  return (
    <main style={styles.page}>
      <div style={styles.card}>
        <div style={styles.logo}>Gallium</div>
        <h1 style={styles.title}>{t('acceptInvite.title')}</h1>
        <p style={styles.sub}>{t('acceptInvite.subtitle')}</p>

        <form onSubmit={onSubmit} style={styles.form}>
          <div style={styles.row2}>
            <Field label={t('acceptInvite.firstNameLabel')}>
              <input
                style={styles.input}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
                minLength={1}
                maxLength={100}
              />
            </Field>
            <Field label={t('acceptInvite.lastNameLabel')}>
              <input
                style={styles.input}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                required
                minLength={1}
                maxLength={100}
              />
            </Field>
          </div>

          <Field label={t('acceptInvite.passwordLabel')}>
            <input
              type="password"
              style={styles.input}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={12}
              autoComplete="new-password"
            />
            <span style={styles.hint}>{t('acceptInvite.passwordHint')}</span>
          </Field>

          <Field label={t('acceptInvite.confirmPasswordLabel')}>
            <input
              type="password"
              style={styles.input}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={12}
              autoComplete="new-password"
            />
          </Field>

          {error && <div style={styles.error}>{error}</div>}

          <button type="submit" style={styles.primary} disabled={submitting}>
            {submitting ? t('acceptInvite.creating') : t('acceptInvite.createAccount')}
          </button>
        </form>
      </div>
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={styles.field}>
      <span style={styles.fieldLabel}>{label}</span>
      {children}
    </label>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px', background: 'var(--color-bg, #f8fafc)' },
  card: { width: '100%', maxWidth: 460, background: '#fff', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '32px 28px', display: 'flex', flexDirection: 'column', gap: 20 },
  logo: { fontSize: 20, fontWeight: 700, color: 'var(--color-primary)' },
  title: { margin: 0, fontSize: 20, fontWeight: 600 },
  sub: { margin: 0, fontSize: 13, color: 'var(--color-muted)' },
  form: { display: 'flex', flexDirection: 'column', gap: 16 },
  row2: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 },
  field: { display: 'flex', flexDirection: 'column', gap: 4 },
  fieldLabel: { fontSize: 13, color: 'var(--color-muted)' },
  input: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 10px', fontSize: 14, width: '100%', boxSizing: 'border-box' },
  hint: { fontSize: 12, color: 'var(--color-muted)', marginTop: 2 },
  error: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  primary: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '10px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer', width: '100%' },
};
