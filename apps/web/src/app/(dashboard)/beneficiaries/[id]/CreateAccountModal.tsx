'use client';

// Modal for staff to create a portal account for a beneficiary directly.
// POSTs to /api/admin/beneficiaries/[id]/portal-account with username + email.
import { useState } from 'react';
import { useTranslations } from 'next-intl';

function getCsrf(): string {
  if (typeof document === 'undefined') return '';
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'ga10_csrf') return decodeURIComponent(rest.join('='));
  }
  return '';
}

interface Props {
  beneficiaryId: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function CreateAccountModal({ beneficiaryId, onClose, onSuccess }: Props) {
  const t = useTranslations('beneficiaries.portalAccount');

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/beneficiaries/${beneficiaryId}/portal-account`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': getCsrf(),
        },
        body: JSON.stringify({ username, sendCredentialsTo: email }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({})) as { error?: { code?: string } };
        setError(data?.error?.code === 'conflict' ? 'account_already_exists' : t('createError'));
        return;
      }
      onSuccess();
    } catch {
      setError(t('createError'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.dialog} onClick={(e) => e.stopPropagation()}>
        <div style={styles.header}>
          <h2 style={styles.title}>{t('createAccount')}</h2>
          <button type="button" style={styles.closeBtn} onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} style={styles.form}>
          <div style={styles.field}>
            <label style={styles.label}>{t('username')}</label>
            <input
              style={styles.input}
              type="text"
              required
              minLength={3}
              maxLength={50}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="off"
            />
          </div>

          <div style={styles.field}>
            <label style={styles.label}>{t('email')}</label>
            <input
              style={styles.input}
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          {error && <p style={styles.error}>{error}</p>}

          <div style={styles.footer}>
            <button type="button" style={styles.cancelBtn} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" style={styles.submitBtn} disabled={submitting}>
              {submitting ? t('creating') : t('createAccount')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  dialog: { background: 'var(--color-bg, #fff)', borderRadius: 'var(--radius)', padding: 24, minWidth: 360, maxWidth: 480, width: '100%', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  title: { margin: 0, fontSize: 17, fontWeight: 600 },
  closeBtn: { background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: 'var(--color-muted)', lineHeight: 1 },
  form: { display: 'flex', flexDirection: 'column', gap: 16 },
  field: { display: 'flex', flexDirection: 'column', gap: 4 },
  label: { fontSize: 13, fontWeight: 500, color: 'var(--color-fg)' },
  input: { padding: '8px 10px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', fontSize: 14, width: '100%', boxSizing: 'border-box' },
  error: { color: '#dc2626', fontSize: 13, margin: 0 },
  footer: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
  cancelBtn: { background: 'none', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '7px 14px', fontSize: 13, cursor: 'pointer' },
  submitBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '7px 14px', fontSize: 13, fontWeight: 500, cursor: 'pointer' },
};
