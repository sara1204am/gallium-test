'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/client';
import { acceptStaffConsent } from '@/lib/api/user';
import { logout } from '@/lib/api/auth';

interface ConsentStyle {
  cardBg: string;
  cardFg: string;
  accentColor: string;
  borderColor: string;
  fontFamily: string;
  showLogo: boolean;
  bannerUrl: string | null;
}

interface ConsentClientProps {
  next: string;
  style?: ConsentStyle | null;
  brandingLogoV?: string | null;
}

export function ConsentClient({ next, style, brandingLogoV }: ConsentClientProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const t = useTranslations('dashboardPages');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Synchronous guard: catches same-tick double-clicks before React can
  // re-render and apply the disabled={busy} attribute.
  const acceptingRef = useRef(false);

  async function onAccept() {
    if (acceptingRef.current) return;
    acceptingRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await acceptStaffConsent();
      // refetchQueries waits for fresh ['me'] data (with staffConsentAcceptedAt
      // set) to land in cache before navigating. Without this, home-client.tsx
      // could mount with stale null and bounce back to /consent.
      await queryClient.refetchQueries({ queryKey: ['me'] });
      router.replace(next);
    } catch (e) {
      setError(e instanceof ApiError ? e.code : t('consent.acceptFailed'));
      acceptingRef.current = false; // allow retry after error
      setBusy(false);
    }
  }

  async function onDecline() {
    await logout().catch(() => {});
    router.replace('/login?reason=consent');
  }

  const cardStyle: React.CSSProperties = {
    ...styles.card,
    ...(style ? {
      background: style.cardBg,
      color: style.cardFg,
      borderColor: style.borderColor,
      fontFamily: style.fontFamily,
    } : {}),
  };

  const acceptStyle: React.CSSProperties = {
    ...styles.accept,
    ...(style ? { background: style.accentColor } : {}),
  };

  return (
    <div style={cardStyle}>
      {/* Optional banner image */}
      {style?.bannerUrl && (
        <img
          src={style.bannerUrl}
          alt=""
          style={{ width: '100%', borderRadius: 'var(--radius)', objectFit: 'cover', maxHeight: 120, marginBottom: -8 }}
        />
      )}
      {/* Optional branding logo */}
      {style?.showLogo && brandingLogoV && (
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 4 }}>
          <img src={brandingLogoV} alt="" style={{ maxHeight: 48, objectFit: 'contain' }} />
        </div>
      )}
      <h1 style={styles.title}>{t('consent.title')}</h1>
      <p style={styles.version}>{t('consent.version')}</p>

      <div style={styles.terms}>
        <p>{t('consent.intro')}</p>
        <ol style={styles.list}>
          <li>{t('consent.term1')}</li>
          <li>{t('consent.term2')}</li>
          <li>{t('consent.term3')}</li>
          <li>{t('consent.term4')}</li>
          <li>{t('consent.term5')}</li>
        </ol>
      </div>

      {error && <p style={styles.error}>{error}</p>}

      <div style={styles.actions}>
        <button type="button" onClick={onDecline} style={styles.decline} disabled={busy}>
          {t('consent.decline')}
        </button>
        <button type="button" onClick={onAccept} style={acceptStyle} disabled={busy}>
          {busy ? t('consent.saving') : t('consent.accept')}
        </button>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  card: { maxWidth: 540, margin: '0 auto', background: 'var(--color-bg)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow-sm)', padding: 32, display: 'flex', flexDirection: 'column', gap: 20 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  version: { margin: 0, fontSize: 12, color: 'var(--color-muted)' },
  terms: { background: '#f9fafb', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '16px 20px', fontSize: 14, lineHeight: 1.6 },
  list: { margin: '8px 0 0', paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6 },
  error: { margin: 0, color: 'var(--color-danger)', fontSize: 13 },
  actions: { display: 'flex', gap: 12, justifyContent: 'flex-end' },
  decline: { background: 'transparent', color: 'var(--color-muted)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '10px 16px', fontSize: 14, cursor: 'pointer' },
  accept: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '10px 20px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
};
