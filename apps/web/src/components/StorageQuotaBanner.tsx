'use client';

// StorageQuotaBanner (UPL-006).
//
// A small `aria-live` strip that surfaces OPFS storage pressure. Renders nothing
// while there is ample free space; `warn` nudges; `block` shows a "free up
// space" CTA (links to the library where pinned offline files can be removed).
// Re-checks on mount and whenever `refreshKey` changes (e.g. after a stage).
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { type QuotaVerdict, ambientVerdict, checkQuota } from '@/lib/opfs/quota';

interface StorageQuotaBannerProps {
  /** Bump to force a re-check (e.g. after staging a file offline). */
  refreshKey?: number;
}

const STYLES: Record<'warn' | 'block', { background: string; color: string }> = {
  warn: { background: 'var(--color-warning, #d97706)', color: '#fff' },
  block: { background: 'var(--color-danger, #dc2626)', color: '#fff' },
};

export function StorageQuotaBanner({ refreshKey = 0 }: StorageQuotaBannerProps) {
  const t = useTranslations('offline.storage');
  const [verdict, setVerdict] = useState<QuotaVerdict | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { free } = await checkQuota();
      if (!cancelled) setVerdict(ambientVerdict(free));
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  if (!verdict || verdict === 'ok') return null;
  const style = STYLES[verdict];

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 12px',
        borderRadius: 'var(--radius, 6px)',
        fontSize: 13,
        ...style,
      }}
    >
      <i className="pi pi-database" aria-hidden="true" />
      <span style={{ flex: 1 }}>{t(`${verdict}Message`)}</span>
      {verdict === 'block' && (
        <Link
          href="/library"
          style={{ color: '#fff', textDecoration: 'underline', fontWeight: 600 }}
        >
          {t('freeUpCta')}
        </Link>
      )}
    </div>
  );
}
