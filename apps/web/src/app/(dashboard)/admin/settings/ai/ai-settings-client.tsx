'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { useTranslations } from 'next-intl';

interface AiSetting {
  key: string;
  tier: number;
  description: string;
  visibility: string;
  defaultEnabled: boolean;
  globalEnabled: boolean;
  enabled: boolean;
  overridden: boolean;
  globallyDisabled: boolean;
}

interface AiBudget {
  officeId: string | null;
  month: string;
  spendUsd: number;
  limitUsd: number;
  pctUsed: number;
  calls: number;
  inputTokens: number;
  outputTokens: number;
}

async function fetchSettings(officeId: string | null): Promise<AiSetting[]> {
  const qs = officeId ? `?officeId=${encodeURIComponent(officeId)}` : '?officeId=';
  const res = await fetch(`/api/admin/ai-settings${qs}`, { credentials: 'include' });
  if (!res.ok) throw new Error('Failed to load AI settings');
  return res.json() as Promise<AiSetting[]>;
}

async function fetchBudget(officeId: string | null): Promise<AiBudget> {
  const qs = officeId ? `?officeId=${encodeURIComponent(officeId)}` : '';
  const res = await fetch(`/api/admin/ai-budget${qs}`, { credentials: 'include' });
  if (!res.ok) throw new Error('Failed to load AI budget');
  return res.json() as Promise<AiBudget>;
}

function getCsrf(): string {
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'ga10_csrf') return decodeURIComponent(rest.join('='));
  }
  return '';
}

async function toggleSetting(capKey: string, enabled: boolean, officeId: string | null) {
  const res = await fetch('/api/admin/ai-settings', {
    method: 'PUT',
    credentials: 'include',
    headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
    body: JSON.stringify({ capKey, enabled, officeId }),
  });
  if (!res.ok) throw new Error('Failed to update setting');
}

async function resetSetting(capKey: string, officeId: string | null) {
  const res = await fetch('/api/admin/ai-settings', {
    method: 'DELETE',
    credentials: 'include',
    headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
    body: JSON.stringify({ capKey, officeId }),
  });
  if (!res.ok) throw new Error('Failed to reset setting');
}

const TIER_COLORS: Record<number, string> = {
  1: 'var(--color-primary)',
  2: '#7c3aed',
  3: '#0891b2',
};

export function AiSettingsClient() {
  const t = useTranslations('adminPages');
  const [settings, setSettings] = useState<AiSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [budget, setBudget] = useState<AiBudget | null>(null);
  const [budgetError, setBudgetError] = useState(false);
  // null = global view, a string = office-scoped view
  const [officeId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, b] = await Promise.allSettled([
        fetchSettings(officeId),
        fetchBudget(officeId),
      ]);
      if (s.status === 'fulfilled') setSettings(s.value);
      else setError(t('settings.ai.settingsLoadError'));
      if (b.status === 'fulfilled') { setBudget(b.value); setBudgetError(false); }
      else setBudgetError(true);
    } finally {
      setLoading(false);
    }
  }, [officeId, t]);

  useEffect(() => { void load(); }, [load]);

  // Subscribe to SSE so any admin's toggle reflects here within ~1 s.
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    const es = new EventSource('/api/admin/ai-settings/events');
    es.addEventListener('ai_settings_updated', () => { void loadRef.current(); });
    es.onerror = () => { /* silent — reconnect is automatic */ };
    return () => es.close();
  }, []);

  async function toggle(key: string, next: boolean) {
    setSaving(key);
    try {
      await toggleSetting(key, next, officeId);
      setSettings((prev) =>
        prev.map((s) =>
          s.key === key
            ? { ...s, enabled: next, overridden: true, globallyDisabled: !next && officeId === null }
            : s,
        ),
      );
    } catch {
      setError(t('settings.ai.saveError'));
    } finally {
      setSaving(null);
    }
  }

  async function reset(key: string) {
    setSaving(key);
    try {
      await resetSetting(key, officeId);
      await load();
    } catch {
      setError(t('settings.ai.resetError'));
    } finally {
      setSaving(null);
    }
  }

  const tiers = [1, 2, 3];

  if (loading) return <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>{t('settings.ai.loading')}</p>;
  if (error) return <p style={{ color: 'var(--color-danger)', fontSize: 14 }}>{error}</p>;

  const pct = budget ? Math.round(budget.pctUsed * 100) : 0;
  const barColor = pct >= 100 ? 'var(--color-danger)' : pct >= 80 ? '#f59e0b' : 'var(--color-primary)';

  return (
    <div>
      <section style={S.budgetCard}>
        <div style={S.budgetHeader}>
          <span style={S.budgetTitle}>{t('settings.ai.monthlySpend')}</span>
          {budget && (
            <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>{budget.month}</span>
          )}
          {pct >= 80 && pct < 100 && (
            <span style={{ ...S.budgetBadge, background: '#fef3c7', color: '#92400e', borderColor: '#fde68a' }}>
              {t('settings.ai.approachingLimit', { pct })}
            </span>
          )}
          {pct >= 100 && (
            <span style={{ ...S.budgetBadge, background: '#fef2f2', color: 'var(--color-danger)', borderColor: '#fecaca' }}>
              {t('settings.ai.budgetExceeded')}
            </span>
          )}
        </div>
        {budgetError ? (
          <p style={{ color: 'var(--color-muted)', fontSize: 13, margin: 0 }}>{t('settings.ai.spendLoadError')}</p>
        ) : budget ? (
          <>
            <div style={S.barTrack}>
              <div style={{ ...S.barFill, width: `${Math.min(pct, 100)}%`, background: barColor }} />
            </div>
            <div style={S.budgetStats}>
              <span>
                <strong style={{ color: barColor }}>${budget.spendUsd.toFixed(2)}</strong>
                {' / '}
                <span style={{ color: 'var(--color-muted)' }}>${budget.limitUsd.toFixed(2)}</span>
              </span>
              <span style={{ color: 'var(--color-muted)', fontSize: 12 }}>
                {t('settings.ai.callsAndTokens', {
                  calls: budget.calls.toLocaleString(),
                  tokens: (budget.inputTokens + budget.outputTokens).toLocaleString(),
                })}
              </span>
            </div>
          </>
        ) : null}
      </section>

      {tiers.map((tier) => {
        const group = settings.filter((s) => s.tier === tier && s.visibility !== 'hidden');
        if (group.length === 0) return null;
        return (
          <section key={tier} style={S.section}>
            <h2 style={{ ...S.tierLabel, color: TIER_COLORS[tier] ?? 'inherit' }}>
              {t(`settings.ai.tiers.${tier}` as 'settings.ai.tiers.1' | 'settings.ai.tiers.2' | 'settings.ai.tiers.3')}
            </h2>
            <table style={S.table}>
              <thead>
                <tr>
                  <th style={S.th}>{t('settings.ai.columns.capability')}</th>
                  <th style={S.th}>{t('settings.ai.columns.description')}</th>
                  <th style={{ ...S.th, width: 100, textAlign: 'center' }}>{t('settings.ai.columns.enabled')}</th>
                  <th style={{ ...S.th, width: 80 }}></th>
                </tr>
              </thead>
              <tbody>
                {group.map((s) => (
                  <tr key={s.key} style={S.row}>
                    <td style={S.td}>
                      <code style={S.keyCode}>{s.key}</code>
                      {s.globallyDisabled && (
                        <span style={S.badge}>{t('settings.ai.globallyDisabled')}</span>
                      )}
                    </td>
                    <td style={{ ...S.td, color: 'var(--color-muted)', fontSize: 13 }}>
                      {s.description}
                    </td>
                    <td style={{ ...S.td, textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={() => !s.globallyDisabled && toggle(s.key, !s.enabled)}
                        disabled={saving === s.key || s.globallyDisabled}
                        style={{
                          ...S.toggle,
                          background: s.enabled ? 'var(--color-primary)' : 'var(--color-border)',
                          opacity: s.globallyDisabled ? 0.4 : 1,
                          cursor: s.globallyDisabled ? 'not-allowed' : 'pointer',
                        }}
                        aria-pressed={s.enabled}
                        aria-label={`Toggle ${s.key}`}
                      >
                        <span
                          style={{
                            ...S.toggleThumb,
                            transform: s.enabled ? 'translateX(18px)' : 'translateX(2px)',
                          }}
                        />
                      </button>
                    </td>
                    <td style={S.td}>
                      {s.overridden && (
                        <button
                          type="button"
                          onClick={() => reset(s.key)}
                          disabled={saving === s.key}
                          style={S.resetBtn}
                        >
                          {t('settings.ai.reset')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}

const S: Record<string, React.CSSProperties> = {
  budgetCard: { background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '16px 20px', marginBottom: 28 },
  budgetHeader: { display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' },
  budgetTitle: { fontWeight: 700, fontSize: 14, flex: 1 },
  budgetBadge: { fontSize: 11, border: '1px solid', borderRadius: 4, padding: '2px 8px' },
  barTrack: { height: 8, background: 'var(--color-border)', borderRadius: 4, overflow: 'hidden', marginBottom: 8 },
  barFill: { height: '100%', borderRadius: 4, transition: 'width 0.3s ease' },
  budgetStats: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 },
  section: { marginBottom: 36 },
  tierLabel: { fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 14 },
  th: { textAlign: 'left', padding: '8px 12px', borderBottom: '2px solid var(--color-border)', fontWeight: 600, fontSize: 13, color: 'var(--color-muted)' },
  td: { padding: '10px 12px', borderBottom: '1px solid var(--color-border)', verticalAlign: 'middle' },
  row: {},
  keyCode: { fontFamily: 'monospace', fontSize: 13, background: 'var(--color-border)', padding: '2px 6px', borderRadius: 4 },
  badge: { marginLeft: 8, fontSize: 11, background: '#fef2f2', color: 'var(--color-danger)', border: '1px solid #fecaca', borderRadius: 4, padding: '1px 6px' },
  toggle: { position: 'relative', width: 42, height: 24, borderRadius: 12, border: 'none', transition: 'background 0.15s' },
  toggleThumb: { position: 'absolute', top: 3, width: 18, height: 18, borderRadius: 9, background: '#fff', transition: 'transform 0.15s', display: 'block' },
  resetBtn: { fontSize: 12, color: 'var(--color-muted)', background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 4, padding: '3px 10px', cursor: 'pointer' },
};
