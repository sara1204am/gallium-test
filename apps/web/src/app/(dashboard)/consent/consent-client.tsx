'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/client';
import { acceptStaffConsent } from '@/lib/api/user';
import { logout } from '@/lib/api/auth';
import { langInfo, langOptions } from '@/components/consent/lib';
import { Dropdown, EmptyState, Icon, Prose, Tag } from '@/components/consent/ui';

interface GateTranslation {
  lang: string;
  title: string;
  content: string;
  defaultLang: boolean;
}
interface GateAgreement {
  versionId: string;
  translations: GateTranslation[];
}

export function ConsentClient({
  next,
  agreement,
  brandingLogoV,
}: {
  next: string;
  agreement: GateAgreement;
  brandingLogoV?: string | null;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const t = useTranslations('consent');
  const defaultTr = agreement.translations.find((x) => x.defaultLang) ?? agreement.translations[0];
  const [lang, setLang] = useState(defaultTr?.lang ?? 'en');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const acceptingRef = useRef(false);

  const tr = agreement.translations.find((x) => x.lang === lang) ?? defaultTr;
  const langOpts = langOptions().filter((o) => agreement.translations.some((x) => x.lang === o.value));

  async function onAccept() {
    if (acceptingRef.current) return;
    acceptingRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await acceptStaffConsent();
      await queryClient.refetchQueries({ queryKey: ['me'] });
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.code : t('gate.acceptFailed'));
      acceptingRef.current = false;
      setBusy(false);
    }
  }

  async function onDecline() {
    await logout().catch(() => {});
    router.replace('/login?reason=consent');
  }

  if (!tr) return null;

  return (
    <div className="cx-gate-bg cx">
      <div className="cx-gate-card">
        <div className="cx-gate-banner">
          <div className="cx-gate-logo">
            {brandingLogoV ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={brandingLogoV} alt="" style={{ maxHeight: 40, maxWidth: 40, objectFit: 'contain' }} />
            ) : (
              <div className="g">G</div>
            )}
          </div>
        </div>
        <div className="cx-gate-body">
          {done ? (
            <EmptyState
              icon="check-circle"
              title={t('gate.recordedTitle')}
              sub={t('gate.recordedSub', { version: agreement.versionId })}
              action={
                <button type="button" className="g-btn g-btn-primary" onClick={() => router.replace(next)}>
                  <Icon name="arrow-right" />
                  {t('gate.continue')}
                </button>
              }
            />
          ) : (
            <>
              <div className="cx-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 6 }}>
                <div>
                  <div className="cx-gate-kicker">{t('gate.kicker')}</div>
                  <h2 className="cx-gate-title">{tr.title}</h2>
                </div>
                {langOpts.length > 1 && (
                  <div style={{ width: 150, flexShrink: 0 }}>
                    <Dropdown value={lang} onChange={setLang} options={langOpts} withFlags />
                  </div>
                )}
              </div>
              <div className="cx-row" style={{ gap: 8, margin: '14px 0' }}>
                <Tag tone="draft" icon="tag">{agreement.versionId}</Tag>
                <Tag tone="message" icon="shield">{t('gate.required')}</Tag>
              </div>
              <Prose
                html={tr.content}
                style={{
                  maxHeight: 300,
                  overflowY: 'auto',
                  borderTop: '1px solid var(--g-border-2)',
                  borderBottom: '1px solid var(--g-border-2)',
                  padding: '16px 8px 16px 0',
                }}
              />
              {error && <p className="g-error-text" style={{ marginTop: 12 }}><Icon name="exclamation-circle" />{error}</p>}
              <div className="cx-row cx-wrap" style={{ justifyContent: 'space-between', gap: 12, padding: '18px 0 6px' }}>
                <button type="button" className="g-btn g-btn-danger-soft" onClick={onDecline} disabled={busy}>
                  <Icon name="times" />
                  {t('gate.decline')}
                </button>
                <button type="button" className="g-btn g-btn-primary" onClick={onAccept} disabled={busy} data-testid="gate-accept">
                  {busy ? <Icon name="spinner" style={{ animation: 'spin 0.7s linear infinite' }} /> : <Icon name="check" />}
                  {t('gate.accept')}
                </button>
              </div>
            </>
          )}
        </div>
        <div className="cx-gate-foot">
          <span><Icon name="lock" style={{ marginRight: 5 }} />{t('gate.lockNote')}</span>
          <span>Gallium</span>
        </div>
      </div>
    </div>
  );
}
