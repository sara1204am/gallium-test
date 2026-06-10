'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

type Status = 'verifying' | 'error' | 'ok';

type TFn = ReturnType<typeof useTranslations<'accessPages'>>;

function formatError(code: string | null, t: TFn): string {
  switch (code) {
    case 'missing': return t('portalVerify.errors.missing');
    case 'magic_link_invalid': return t('portalVerify.errors.magic_link_invalid');
    case 'portal_account_suspended': return t('portalVerify.errors.portal_account_suspended');
    default: return t('portalVerify.errors.generic');
  }
}

export function VerifyClient() {
  const t = useTranslations('accessPages');
  const router = useRouter();
  const params = useSearchParams();
  const [status, setStatus] = useState<Status>('verifying');
  const [errorCode, setErrorCode] = useState<string | null>(null);

  useEffect(() => {
    const token = params.get('token');
    if (!token) {
      setStatus('error');
      setErrorCode('missing');
      return;
    }
    fetch('/api/auth/portal/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        if (res.ok) {
          setStatus('ok');
          router.replace('/portal');
          router.refresh();
          return;
        }
        const body = await res.json().catch(() => ({}));
        setErrorCode(body?.error?.code ?? 'unknown');
        setStatus('error');
      })
      .catch(() => {
        setStatus('error');
        setErrorCode('network');
      });
  }, [params, router]);

  if (status === 'verifying') {
    return <p style={styles.text}>{t('portalVerify.checkingLink')}</p>;
  }
  if (status === 'ok') {
    return <p style={styles.text}>{t('portalVerify.success')}</p>;
  }
  return (
    <div role="alert" style={styles.errorBlock}>
      <strong>{t('portalVerify.failedTitle')}</strong>
      <p style={styles.text}>{formatError(errorCode, t)}</p>
      <a href="/portal/login" style={styles.link}>
        {t('portalVerify.requestNewLink')}
      </a>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  text: { color: 'var(--color-muted)', fontSize: 14, margin: '8px 0' },
  errorBlock: { display: 'flex', flexDirection: 'column', gap: 8 },
  link: { color: 'var(--color-primary)', fontSize: 14 },
};
