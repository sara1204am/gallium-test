'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

interface MeDto {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  birthDate: string | null;
  status: string | null;
}

interface DmsItem {
  id: string;
  name: string;
  fileName: string;
  fileMime: string | null;
  fileSize: string | null;
  createdAt: string;
}

interface Props {
  me: MeDto;
  otpVerified: boolean;
}

function readCsrf(): string | null {
  const match = document.cookie.match(/(?:^|;\s*)ga10_portal_csrf=([^;]+)/);
  if (!match || !match[1]) return null;
  return decodeURIComponent(match[1]);
}

export function PortalDashboard({ me, otpVerified: initialOtp }: Props) {
  const t = useTranslations('accessPages');
  const router = useRouter();
  const [otpVerified, setOtpVerified] = useState(initialOtp);
  const [otpStep, setOtpStep] = useState<'idle' | 'sent' | 'sending' | 'verifying'>('idle');
  const [otpCode, setOtpCode] = useState('');
  const [otpDestination, setOtpDestination] = useState<string | null>(null);
  const [items, setItems] = useState<DmsItem[] | null>(null);
  const [dmsError, setDmsError] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);

  const loadDms = useCallback(async () => {
    setDmsError(null);
    const res = await fetch('/api/portal/dms');
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setDmsError(body?.error?.code ?? 'unknown');
      setItems([]);
      return;
    }
    const body = await res.json();
    setItems(body.items ?? []);
  }, []);

  useEffect(() => {
    if (otpVerified) loadDms();
  }, [otpVerified, loadDms]);

  async function startOtp() {
    setOtpStep('sending');
    setOtpError(null);
    const csrf = readCsrf();
    if (!csrf) {
      setOtpStep('idle');
      setOtpError('csrf_missing');
      return;
    }
    const res = await fetch('/api/auth/portal/otp/send', {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' },
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setOtpError(body?.error?.code ?? 'unknown');
      setOtpStep('idle');
      return;
    }
    const body = await res.json();
    setOtpDestination(body.destinationMasked);
    setOtpStep('sent');
  }

  async function submitOtp(e: React.FormEvent) {
    e.preventDefault();
    setOtpStep('verifying');
    setOtpError(null);
    const csrf = readCsrf();
    if (!csrf) {
      setOtpError('csrf_missing');
      setOtpStep('sent');
      return;
    }
    const res = await fetch('/api/auth/portal/otp/verify', {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: otpCode }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setOtpError(body?.error?.code ?? 'unknown');
      setOtpStep('sent');
      return;
    }
    setOtpVerified(true);
    setOtpStep('idle');
  }

  async function viewDocument(id: string) {
    const res = await fetch(`/api/portal/dms/${id}`);
    if (!res.ok) return;
    const body = await res.json();
    if (body.url) window.open(body.url, '_blank', 'noopener,noreferrer');
  }

  async function logout() {
    await fetch('/api/auth/portal/logout', { method: 'POST' });
    router.replace('/portal/login');
    router.refresh();
  }

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <h1 style={styles.h1}>
          {t('portalDashboard.greeting', {
            firstName: me.firstName ?? t('portalDashboard.defaultName'),
            lastName: me.lastName ?? '',
          })}
        </h1>
        <button type="button" onClick={logout} style={styles.linkBtn}>
          {t('portalDashboard.logout')}
        </button>
      </header>

      <section style={styles.section}>
        <h2 style={styles.h2}>{t('portalDashboard.myDataTitle')}</h2>
        <dl style={styles.dl}>
          <dt>{t('portalDashboard.emailLabel')}</dt>
          <dd>{me.email ?? '—'}</dd>
          <dt>{t('portalDashboard.birthDateLabel')}</dt>
          <dd>{me.birthDate ? me.birthDate.slice(0, 10) : '—'}</dd>
          <dt>{t('portalDashboard.statusLabel')}</dt>
          <dd>{me.status ?? '—'}</dd>
        </dl>
      </section>

      <section style={styles.section}>
        <h2 style={styles.h2}>{t('portalDashboard.myDocsTitle')}</h2>
        {!otpVerified && (
          <div style={styles.otpPanel}>
            <p style={styles.muted}>
              {t('portalDashboard.otpRequired')}
            </p>
            {otpStep === 'idle' && (
              <button type="button" onClick={startOtp} style={styles.submit}>
                {t('portalDashboard.sendOtp')}
              </button>
            )}
            {otpStep === 'sending' && <p style={styles.muted}>{t('portalDashboard.sendingOtp')}</p>}
            {(otpStep === 'sent' || otpStep === 'verifying') && (
              <form onSubmit={submitOtp} style={styles.form}>
                <p style={styles.muted}>
                  {t('portalDashboard.otpSentTo', { destination: otpDestination ?? t('portalDashboard.yourPhone') })}
                </p>
                <input
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  style={styles.input}
                  placeholder="123456"
                />
                <button
                  type="submit"
                  disabled={otpCode.length !== 6 || otpStep === 'verifying'}
                  style={styles.submit}
                >
                  {otpStep === 'verifying' ? t('portalDashboard.verifying') : t('portalDashboard.verify')}
                </button>
              </form>
            )}
            {otpError && (
              <div role="alert" style={styles.error}>
                {formatOtpError(otpError, t)}
              </div>
            )}
          </div>
        )}
        {otpVerified && (
          <div>
            {items === null && <p style={styles.muted}>{t('portalDashboard.loadingDocs')}</p>}
            {dmsError && <p style={styles.error}>{formatDmsError(dmsError, t)}</p>}
            {items !== null && items.length === 0 && (
              <p style={styles.muted}>{t('portalDashboard.noDocs')}</p>
            )}
            {items !== null && items.length > 0 && (
              <ul style={styles.list}>
                {items.map((it) => (
                  <li key={it.id} style={styles.listItem}>
                    <div>
                      <div style={{ fontWeight: 500 }}>{it.name}</div>
                      <div style={styles.muted}>
                        {it.fileName} ·{' '}
                        {it.createdAt ? it.createdAt.slice(0, 10) : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => viewDocument(it.id)}
                      style={styles.linkBtn}
                    >
                      {t('portalDashboard.openDoc')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </main>
  );
}

type TFn = ReturnType<typeof useTranslations<'accessPages'>>;

function formatOtpError(code: string, t: TFn): string {
  switch (code) {
    case 'otp_invalid': return t('portalDashboard.otpErrors.otp_invalid');
    case 'otp_locked': return t('portalDashboard.otpErrors.otp_locked');
    case 'rate_limited': return t('portalDashboard.otpErrors.rate_limited');
    case 'portal_account_no_phone': return t('portalDashboard.otpErrors.portal_account_no_phone');
    case 'csrf_missing': return t('portalDashboard.otpErrors.csrf_missing');
    default: return t('portalDashboard.otpErrors.generic');
  }
}

function formatDmsError(code: string, t: TFn): string {
  if (code === 'otp_required') return t('portalDashboard.dmsErrors.otp_required');
  return t('portalDashboard.dmsErrors.generic');
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    maxWidth: 720,
    margin: '0 auto',
    padding: '24px 16px',
    color: 'var(--color-fg)',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  h1: { fontSize: 22, fontWeight: 600, margin: 0 },
  h2: { fontSize: 16, fontWeight: 600, margin: '0 0 12px' },
  section: {
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 20,
    marginBottom: 16,
  },
  dl: { margin: 0, display: 'grid', gridTemplateColumns: '160px 1fr', rowGap: 6 },
  otpPanel: { display: 'flex', flexDirection: 'column', gap: 12 },
  form: { display: 'flex', flexDirection: 'column', gap: 8 },
  input: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '8px 10px',
    fontSize: 16,
    letterSpacing: 2,
    width: 140,
  },
  submit: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '8px 12px',
    fontSize: 14,
    fontWeight: 500,
    alignSelf: 'flex-start',
  },
  list: { listStyle: 'none', padding: 0, margin: 0 },
  listItem: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTop: '1px solid var(--color-border)',
    padding: '12px 0',
  },
  linkBtn: {
    background: 'transparent',
    border: 'none',
    color: 'var(--color-primary)',
    fontSize: 14,
    cursor: 'pointer',
  },
  muted: { color: 'var(--color-muted)', fontSize: 13, margin: 0 },
  error: {
    background: '#fef2f2',
    border: '1px solid #fecaca',
    color: 'var(--color-danger)',
    borderRadius: 'var(--radius)',
    padding: '8px 10px',
    fontSize: 13,
  },
};
