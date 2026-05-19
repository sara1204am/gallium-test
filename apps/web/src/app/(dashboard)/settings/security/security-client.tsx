'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  enrollPasskey,
  generateRecoveryCodes,
  listPasskeys,
  type PasskeyListItem,
} from '@/lib/api/passkey';
import { ApiError } from '@/lib/api/client';

export function SecurityClient() {
  const t = useTranslations('dashboardPages');

  function formatError(e: unknown): string {
    if (e instanceof ApiError) return t('settings.security.errorCode', { code: e.code, status: e.status });
    return e instanceof Error ? e.message : t('settings.security.unknownError');
  }

  function formatEnrollError(e: unknown): string {
    if (e instanceof DOMException && e.name === 'NotAllowedError') {
      return t('settings.security.enrollCancelled');
    }
    if (e instanceof ApiError) {
      if (e.code === 'challenge_expired') return t('settings.security.challengeExpired');
      return t('settings.security.enrollFailed', { code: e.code });
    }
    return e instanceof Error ? e.message : t('settings.security.unknownError');
  }

  const [passkeys, setPasskeys] = useState<PasskeyListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [enrollBusy, setEnrollBusy] = useState(false);
  const [nickname, setNickname] = useState('');
  const [enrollError, setEnrollError] = useState<string | null>(null);

  const [codes, setCodes] = useState<string[] | null>(null);
  const [codesBusy, setCodesBusy] = useState(false);
  const [codesError, setCodesError] = useState<string | null>(null);
  const [codesCopied, setCodesCopied] = useState(false);

  async function refresh() {
    try {
      setError(null);
      setPasskeys(await listPasskeys());
    } catch (e) {
      setError(formatError(e));
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: refresh is intentionally excluded — called once on mount
  useEffect(() => {
    refresh();
  }, []);

  async function onEnroll() {
    setEnrollBusy(true);
    setEnrollError(null);
    try {
      await enrollPasskey(nickname.trim() || undefined);
      setNickname('');
      await refresh();
    } catch (e) {
      setEnrollError(formatEnrollError(e));
    } finally {
      setEnrollBusy(false);
    }
  }

  async function onGenerateCodes() {
    if (codes && !confirm(t('settings.security.regenConfirm'))) return;
    setCodesBusy(true);
    setCodesError(null);
    setCodesCopied(false);
    try {
      const r = await generateRecoveryCodes();
      setCodes(r.codes);
    } catch (e) {
      setCodesError(formatError(e));
    } finally {
      setCodesBusy(false);
    }
  }

  async function copyCodes() {
    if (!codes) return;
    await navigator.clipboard.writeText(codes.join('\n'));
    setCodesCopied(true);
    setTimeout(() => setCodesCopied(false), 2000);
  }

  return (
    <div style={styles.stack}>
      {error && <p style={styles.error}>{error}</p>}

      <Section title={t('settings.security.passkeysTitle')} caption={t('settings.security.passkeysCaption')}>
        {!passkeys && <p style={styles.muted}>{t('settings.security.loading')}</p>}
        {passkeys && passkeys.length === 0 && (
          <p style={styles.muted}>{t('settings.security.noPasskeys')}</p>
        )}
        {passkeys && passkeys.length > 0 && (
          <ul style={styles.list}>
            {passkeys.map((p) => (
              <li key={p.id} style={styles.item}>
                <div>
                  <div style={styles.itemTitle}>{p.nickname ?? p.idPreview}</div>
                  <div style={styles.itemMeta}>
                    {t('settings.security.created', { date: fmtDate(p.createdAt) })}
                    {p.lastUsedAt && <> · {t('settings.security.lastUsed', { date: fmtDate(p.lastUsedAt) })}</>}
                    {p.deviceType && <> · {p.deviceType}</>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div style={styles.enroll}>
          <input
            type="text"
            placeholder={t('settings.security.nicknamePlaceholder')}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={100}
            style={styles.input}
          />
          <button type="button" onClick={onEnroll} disabled={enrollBusy} style={styles.primary}>
            {enrollBusy ? t('settings.security.waitingDevice') : t('settings.security.addPasskey')}
          </button>
        </div>
        {enrollError && <p style={styles.error}>{enrollError}</p>}
      </Section>

      <Section
        title={t('settings.security.recoveryTitle')}
        caption={t('settings.security.recoveryCaption')}
      >
        <button type="button" onClick={onGenerateCodes} disabled={codesBusy} style={styles.secondary}>
          {codesBusy ? t('settings.security.generating') : codes ? t('settings.security.regenerate') : t('settings.security.generate')}
        </button>
        {codesError && <p style={styles.error}>{codesError}</p>}
        {codes && (
          <div style={styles.codesBox}>
            <div style={styles.codesRow}>
              <strong>{t('settings.security.saveWarning')}</strong>
              <button type="button" onClick={copyCodes} style={styles.copyBtn}>
                {codesCopied ? t('settings.security.copied') : t('settings.security.copyAll')}
              </button>
            </div>
            <ol style={styles.codes}>
              {codes.map((c) => (
                <li key={c}>
                  <code>{c}</code>
                </li>
              ))}
            </ol>
          </div>
        )}
      </Section>
    </div>
  );
}

function Section({ title, caption, children }: { title: string; caption: string; children: React.ReactNode }) {
  return (
    <section style={styles.section}>
      <h2 style={styles.h2}>{title}</h2>
      <p style={styles.caption}>{caption}</p>
      {children}
    </section>
  );
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString();
}

// formatError and formatEnrollError are called inside the component, so they
// close over `t` via the component scope — kept as local helpers below.

const styles: Record<string, React.CSSProperties> = {
  stack: { display: 'flex', flexDirection: 'column', gap: 24 },
  section: {
    padding: 20,
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    background: 'var(--color-bg)',
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
  },
  h2: { margin: 0, fontSize: 17, fontWeight: 600 },
  caption: { margin: 0, color: 'var(--color-muted)', fontSize: 14 },
  list: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  item: {
    padding: 12,
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
  },
  itemTitle: { fontWeight: 500, fontSize: 14 },
  itemMeta: { color: 'var(--color-muted)', fontSize: 13, marginTop: 2 },
  enroll: { display: 'flex', gap: 8, alignItems: 'stretch' },
  input: {
    flex: 1,
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '8px 10px',
    fontSize: 14,
  },
  primary: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '8px 14px',
    fontSize: 14,
    fontWeight: 500,
  },
  secondary: {
    alignSelf: 'flex-start',
    background: 'transparent',
    color: 'var(--color-fg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '8px 14px',
    fontSize: 14,
  },
  codesBox: {
    padding: 12,
    background: '#fffbeb',
    border: '1px solid #fde68a',
    borderRadius: 'var(--radius)',
  },
  codesRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  copyBtn: {
    background: 'transparent',
    color: 'var(--color-fg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '4px 10px',
    fontSize: 13,
  },
  codes: { margin: 0, paddingLeft: 24, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, fontFamily: 'ui-monospace, SFMono-Regular, monospace', fontSize: 13 },
  muted: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
  error: {
    margin: 0,
    color: 'var(--color-danger)',
    fontSize: 13,
    background: '#fef2f2',
    border: '1px solid #fecaca',
    borderRadius: 'var(--radius)',
    padding: '8px 10px',
  },
};
