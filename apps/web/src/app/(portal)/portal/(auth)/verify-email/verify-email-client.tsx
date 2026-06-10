'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { portalApi, PortalApiError } from '@/lib/api/portal-client';
import { CenteredCardLayout } from '@/components/portal/PortalAuthLayout';
import { Button, Banner } from '@/components/portal/ui';

type VerifyState = 'loading' | 'success' | 'error';

export function VerifyEmailClient() {
  const t = useTranslations('portal.auth');
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const email = searchParams.get('email') ?? '';

  const [state, setState] = useState<VerifyState>('loading');
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  useEffect(() => {
    if (!token) {
      setState('error');
      setErrorCode('missing_token');
      return;
    }

    let cancelled = false;
    async function doVerify() {
      try {
        await portalApi.post('/api/portal/verify-email', { token, email: email || undefined });
        if (!cancelled) setState('success');
      } catch (e) {
        if (!cancelled) {
          setState('error');
          setErrorCode(e instanceof PortalApiError ? e.code : 'network_error');
        }
      }
    }

    void doVerify();
    return () => {
      cancelled = true;
    };
  }, [token, email]);

  async function handleResend() {
    if (!email || resendState !== 'idle') return;
    setResendState('sending');
    try {
      await portalApi.post('/api/portal/resend-verification', { email });
      setResendState('sent');
    } catch {
      setResendState('error');
    }
  }

  // Loading
  if (state === 'loading') {
    return (
      <CenteredCardLayout icon="loader" title={t('verifyEmail.checking')}>
        <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--fg-muted)', margin: 0 }}>
          {t('verifyEmail.pleaseWait')}
        </p>
      </CenteredCardLayout>
    );
  }

  // Success
  if (state === 'success') {
    return (
      <CenteredCardLayout icon="checkCircle" iconBg="var(--success)" title={t('verifyEmail.successHeading')}>
        <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--fg-muted)', margin: '0 0 22px' }}>
          {t('verifyEmail.successBody')}
        </p>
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
          {t('verifyEmail.goToSignIn')}
        </Link>
      </CenteredCardLayout>
    );
  }

  // Error
  function getErrorMessage(): string {
    switch (errorCode) {
      case 'token_expired':
        return t('verifyEmail.errorExpired');
      case 'token_not_found':
      case 'missing_token':
        return t('verifyEmail.errorInvalid');
      case 'already_verified':
        return t('verifyEmail.errorAlreadyVerified');
      default:
        return t('verifyEmail.errorGeneric');
    }
  }

  return (
    <CenteredCardLayout icon="alertCircle" iconBg="var(--danger)" title={t('verifyEmail.errorHeading')}>
      <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--fg-muted)', margin: '0 0 16px' }}>
        {getErrorMessage()}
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
        {email && errorCode !== 'already_verified' && (
          <Button
            type="button"
            variant="primary"
            size="lg"
            block
            loading={resendState === 'sending'}
            disabled={resendState === 'sending' || resendState === 'sent'}
            onClick={handleResend}
          >
            {resendState === 'sent' ? t('verifyEmail.resentLabel') : t('verifyEmail.resendLink')}
          </Button>
        )}
        <Link
          href="/portal/login"
          style={{
            display: 'block',
            textAlign: 'center',
            padding: '0 22px',
            height: 48,
            lineHeight: '48px',
            borderRadius: 'var(--r-md)',
            background: 'transparent',
            border: '1px solid var(--border-strong)',
            color: 'var(--fg-secondary)',
            fontWeight: 600,
            fontSize: 15,
            textDecoration: 'none',
          }}
        >
          {t('verifyEmail.backToLogin')}
        </Link>
      </div>
    </CenteredCardLayout>
  );
}
