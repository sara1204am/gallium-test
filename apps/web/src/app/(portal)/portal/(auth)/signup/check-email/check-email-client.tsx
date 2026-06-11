'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { portalApi, PortalApiError } from '@/lib/api/portal-client';
import { CenteredCardLayout } from '@/components/portal/PortalAuthLayout';
import { Button, Banner } from '@/components/portal/ui';

/** Mask an email address for privacy: a•••a@gmail.com */
function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return email;
  if (local.length <= 2) return `${local[0]}•••@${domain}`;
  return `${local[0]}•••${local[local.length - 1]}@${domain}`;
}

export function CheckEmailClient() {
  const t = useTranslations('portal.auth');
  const searchParams = useSearchParams();
  const email = searchParams.get('email') ?? '';
  const maskedEmail = email ? maskEmail(decodeURIComponent(email)) : '';

  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  async function handleResend() {
    if (!email || resendState === 'sending' || resendState === 'sent') return;
    setResendState('sending');
    try {
      await portalApi.post('/api/portal/resend-verification', {
        email: decodeURIComponent(email),
      });
      setResendState('sent');
    } catch (e) {
      if (e instanceof PortalApiError && e.code === 'rate_limited') {
        setResendState('sent'); // show "sent" to avoid UX confusion
      } else {
        setResendState('error');
      }
    }
  }

  return (
    <CenteredCardLayout icon="mail" title={t('checkEmail.heading')}>
      <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--fg-muted)', margin: '0 0 22px' }}>
        {t('checkEmail.body')}{' '}
        {maskedEmail && (
          <strong style={{ color: 'var(--fg-primary)' }}>{maskedEmail}</strong>
        )}
        . {t('checkEmail.linkValid')}
      </p>

      {resendState === 'sent' && (
        <div style={{ marginBottom: 16 }}>
          <Banner variant="info">{t('checkEmail.resendSent')}</Banner>
        </div>
      )}
      {resendState === 'error' && (
        <div style={{ marginBottom: 16 }}>
          <Banner variant="danger">{t('checkEmail.resendError')}</Banner>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Link
          href="/portal/login"
          style={{
            display: 'block',
            textAlign: 'center',
            padding: '0 22px',
            height: 48,
            lineHeight: '48px',
            borderRadius: 'var(--r-md)',
            background: 'var(--primary)',
            color: '#fff',
            fontWeight: 600,
            fontSize: 15,
            textDecoration: 'none',
          }}
        >
          {t('checkEmail.goToSignIn')}
        </Link>

        <Button
          type="button"
          variant="ghost"
          size="lg"
          block
          onClick={() => window.history.back()}
        >
          {t('checkEmail.back')}
        </Button>
      </div>

      <p style={{ marginTop: 18, fontSize: 12, color: 'var(--fg-muted)' }}>
        {t('checkEmail.didntGet')}{' '}
        <button
          type="button"
          onClick={handleResend}
          disabled={resendState === 'sending' || resendState === 'sent'}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            color: resendState === 'sent' ? 'var(--fg-muted)' : 'var(--primary)',
            fontWeight: 600,
            fontSize: 12,
            cursor: resendState === 'sent' ? 'default' : 'pointer',
          }}
        >
          {resendState === 'sending'
            ? t('checkEmail.resending')
            : resendState === 'sent'
            ? t('checkEmail.resendSentShort')
            : t('checkEmail.resend')}
        </button>
      </p>
    </CenteredCardLayout>
  );
}
