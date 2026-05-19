'use client';

import { useState, type FormEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { acceptInvitation } from '@/lib/api/admin-user';
import { ApiError } from '@/lib/api/client';
import { useTranslations } from 'next-intl';

type TFn = ReturnType<typeof useTranslations<'accessPages'>>;

function formatError(e: unknown, t: TFn): string {
  if (e instanceof ApiError) {
    if (e.status === 400 && e.code === 'invalid') return t('invitation.errors.invalid');
    if (e.code === 'token_expired') return t('invitation.errors.token_expired');
    if (e.code === 'token_invalid') return t('invitation.errors.token_invalid');
    if (e.code === 'already_accepted') return t('invitation.errors.already_accepted');
    return t('invitation.errors.generic', { code: e.code, status: e.status });
  }
  return e instanceof Error ? e.message : t('invitation.errors.unknown');
}

export default function AcceptInvitationPage() {
  const t = useTranslations('accessPages');
  const { token } = useParams<{ token: string }>();
  const router = useRouter();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError(t('invitation.errors.passwordMismatch'));
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await acceptInvitation({ token, firstName, lastName, password });
      router.replace('/welcome');
    } catch (e) {
      setError(formatError(e, t));
      setSubmitting(false);
    }
  }

  return (
    <main style={styles.page}>
      <div style={styles.card}>
        <h1 style={styles.title}>{t('invitation.title')}</h1>
        <p style={styles.sub}>{t('invitation.subtitle')}</p>

        <form onSubmit={onSubmit} style={styles.form}>
          <div style={styles.row}>
            <Field label={t('invitation.firstNameLabel')}>
              <input
                style={styles.input}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
                minLength={1}
                maxLength={80}
              />
            </Field>
            <Field label={t('invitation.lastNameLabel')}>
              <input
                style={styles.input}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                required
                minLength={1}
                maxLength={80}
              />
            </Field>
          </div>

          <Field label={t('invitation.passwordLabel')}>
            <input
              type="password"
              style={styles.input}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={12}
              maxLength={128}
              placeholder={t('invitation.passwordPlaceholder')}
            />
          </Field>

          <Field label={t('invitation.confirmPasswordLabel')}>
            <input
              type="password"
              style={styles.input}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={12}
              maxLength={128}
            />
          </Field>

          {error && <div style={styles.error}>{error}</div>}

          <button type="submit" style={styles.primary} disabled={submitting}>
            {submitting ? t('invitation.creating') : t('invitation.createAccount')}
          </button>
        </form>

        <p style={styles.footer}>
          {t('invitation.alreadyHaveAccount')}{' '}
          <Link href="/login" style={styles.link}>{t('invitation.signIn')}</Link>
        </p>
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
  page: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--color-surface, #f9fafb)', padding: '24px' },
  card: { background: 'var(--color-bg, #fff)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '32px', width: '100%', maxWidth: 480 },
  title: { margin: '0 0 4px', fontSize: 22, fontWeight: 600 },
  sub: { margin: '0 0 24px', fontSize: 14, color: 'var(--color-muted)' },
  form: { display: 'flex', flexDirection: 'column', gap: 16 },
  row: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 },
  field: { display: 'flex', flexDirection: 'column', gap: 4 },
  fieldLabel: { fontSize: 13, color: 'var(--color-muted)' },
  input: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 10px', fontSize: 14, width: '100%', boxSizing: 'border-box' as const },
  error: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  primary: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '10px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer', marginTop: 4 },
  footer: { marginTop: 20, fontSize: 13, color: 'var(--color-muted)', textAlign: 'center' as const },
  link: { color: 'var(--color-primary)', textDecoration: 'none' },
};
