'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { AgentStyleCard } from '@ga10/shared';
import { fetchAllSettings, putSection } from '@/lib/api/system-settings';
import { contrastRatio } from '@/lib/color-contrast';
import { useToast } from '@/context/ToastContext';
import { buildPayload } from './payload';

const SCOPE_LABEL_KEYS: Record<AgentStyleCard['scope'], string> = {
  theme: 'cards.style.scopeTheme',
  branding: 'cards.style.scopeBranding',
  login: 'cards.style.scopeLogin',
  portal: 'cards.style.scopePortal',
};

const SCOPE_TO_SECTION: Record<AgentStyleCard['scope'], 'themes' | 'branding' | 'login' | 'portal'> = {
  theme: 'themes',
  branding: 'branding',
  login: 'login',
  portal: 'portal',
};

// Maps a style scope to its system-settings DOMAIN route (6-domain model, §7).
const SCOPE_TO_ADMIN_TAB: Record<AgentStyleCard['scope'], string> = {
  theme: '/admin/system-settings/appearance',
  branding: '/admin/system-settings/appearance',
  login: '/admin/system-settings/access',
  portal: '/admin/system-settings/access',
};

function isHex(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
}

function ThemePreview({ tokens }: { tokens: Record<string, string> }) {
  const primary = tokens.primary ?? '#2563eb';
  const primaryFg = tokens.primaryFg ?? '#ffffff';
  const bg = tokens.bg ?? '#ffffff';
  const fg = tokens.fg ?? '#0a0a0a';
  const border = tokens.border ?? '#e5e5e5';
  const muted = tokens.muted ?? '#737373';
  const danger = tokens.danger ?? '#dc2626';
  const radius = tokens.radius ?? '0.5rem';
  const ratio = isHex(primary) && isHex(primaryFg) ? contrastRatio(primary, primaryFg) : 0;
  return (
    <div className="styling-preview" style={{ background: bg, color: fg, border: `1px solid ${border}`, borderRadius: radius, padding: 12 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
        <span style={{ background: primary, color: primaryFg, padding: '4px 10px', borderRadius: radius, fontSize: 12, fontWeight: 600 }}>Primary</span>
        <span style={{ color: muted, fontSize: 11 }}>Muted text</span>
        <span style={{ color: danger, fontSize: 11 }}>· Danger</span>
      </div>
      <div style={{ display: 'flex', gap: 4 }}>
        {(['primary', 'primaryFg', 'bg', 'fg', 'border', 'muted', 'danger'] as const).map((k) => (
          <div key={k} title={k} style={{ width: 22, height: 22, borderRadius: 4, background: tokens[k] ?? '#000', border: `1px solid ${border}` }} />
        ))}
      </div>
      {ratio > 0 && ratio < 3 && (
        <div className="styling-warn">
          ⚠ {ratio.toFixed(2)}:1 — contrast is low for accessibility (WCAG AA needs 4.5:1 for text, 3:1 for large/UI).
        </div>
      )}
    </div>
  );
}

function BrandingPreview({ card }: { card: AgentStyleCard }) {
  return (
    <div className="styling-preview" style={{ padding: 12, border: '1px solid var(--color-border, #e5e5e5)', borderRadius: 8 }}>
      <div style={{ fontSize: 11, color: '#737373', textTransform: 'uppercase', letterSpacing: 0.5 }}>Platform name</div>
      <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{card.platformName ?? '—'}</div>
      {card.presetId && (
        <div style={{ fontSize: 11, color: '#737373', marginTop: 6 }}>Logo preset: <strong>{card.presetId}</strong></div>
      )}
    </div>
  );
}

function LoginPreview({ card }: { card: AgentStyleCard }) {
  const layout = card.layout ?? 'split-right';
  const solid = isHex(card.solidColor) ? card.solidColor : '#2563eb';
  return (
    <div className="styling-preview" style={{ display: 'flex', height: 100, border: '1px solid var(--color-border, #e5e5e5)', borderRadius: 8, overflow: 'hidden' }}>
      {(layout === 'split-left' || layout === 'fullbg-modal') && (
        <div style={{ flex: 1, background: `linear-gradient(135deg, ${solid}, #0a0a0a)` }} />
      )}
      <div style={{ flex: 1, padding: 12, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4, background: 'var(--color-bg, #fff)' }}>
        <div style={{ height: 8, width: 70, background: '#e5e5e5', borderRadius: 2 }} />
        <div style={{ height: 8, width: 110, background: '#e5e5e5', borderRadius: 2 }} />
        <div style={{ height: 18, width: 90, background: solid, borderRadius: 4, marginTop: 4 }} />
      </div>
      {(layout === 'split-right' || layout === 'solid-color-modal') && (
        <div style={{ flex: 1, background: layout === 'solid-color-modal' ? solid : `linear-gradient(135deg, #1e3a8a, ${solid})` }} />
      )}
    </div>
  );
}

function PortalPreview({ card }: { card: AgentStyleCard }) {
  const from = isHex(card.gradientFrom) ? card.gradientFrom : '#2563eb';
  const to = isHex(card.gradientTo) ? card.gradientTo : '#172554';
  const layout = card.layout ?? 'split-card';
  return (
    <div className="styling-preview" style={{ position: 'relative', height: 100, border: '1px solid var(--color-border, #e5e5e5)', borderRadius: 8, overflow: 'hidden', background: `linear-gradient(135deg, ${from}, ${to})` }}>
      {layout === 'split-card' ? (
        <div style={{ position: 'absolute', right: 12, top: 12, bottom: 12, width: 120, background: 'rgba(255,255,255,0.95)', borderRadius: 8, padding: 8 }}>
          <div style={{ height: 6, width: 50, background: from, borderRadius: 2 }} />
          <div style={{ height: 6, width: 80, background: '#e5e5e5', borderRadius: 2, marginTop: 6 }} />
          <div style={{ height: 6, width: 60, background: '#e5e5e5', borderRadius: 2, marginTop: 4 }} />
          <div style={{ height: 16, width: 70, background: from, borderRadius: 4, marginTop: 8 }} />
        </div>
      ) : (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: 'rgba(255,255,255,0.95)', borderRadius: 8, padding: 12, width: 140 }}>
            <div style={{ height: 6, width: 60, background: from, borderRadius: 2 }} />
            <div style={{ height: 6, width: 100, background: '#e5e5e5', borderRadius: 2, marginTop: 6 }} />
          </div>
        </div>
      )}
    </div>
  );
}

export function StylingCard({ card, onApplied }: { card: AgentStyleCard; onApplied?: () => void }) {
  const t = useTranslations('aiAssistant');
  const toast = useToast();
  const qc = useQueryClient();
  const [applied, setApplied] = useState(false);

  const { data: current, isLoading: loadingCurrent } = useQuery({
    queryKey: ['system-settings'],
    queryFn: fetchAllSettings,
    retry: false,
  });

  const apply = useMutation({
    mutationFn: async () => {
      const section = SCOPE_TO_SECTION[card.scope];
      const payload = buildPayload(card.scope, card, current);
      return putSection<unknown>(section, payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['system-settings'] });
      toast.success(t('cards.style.applied'));
      setApplied(true);
      onApplied?.();
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'apply_failed';
      toast.error(t('cards.style.applyError', { error: msg }));
    },
  });

  const preview = (() => {
    switch (card.scope) {
      case 'theme': return <ThemePreview tokens={card.tokens ?? {}} />;
      case 'branding': return <BrandingPreview card={card} />;
      case 'login': return <LoginPreview card={card} />;
      case 'portal': return <PortalPreview card={card} />;
    }
  })();

  const scopeLabel = t(SCOPE_LABEL_KEYS[card.scope]);

  return (
    <div className="ai-card" data-testid="styling-card" data-scope={card.scope}>
      <div className="ai-card-head">
        <div className="ai-card-ico is-form">
          <i className="pi pi-palette" aria-hidden="true" />
        </div>
        <div className="ai-card-text">
          <div className="ai-card-kicker">{t('cards.style.kicker')} · {scopeLabel}</div>
          <div className="ai-card-title">{t('cards.style.title')}</div>
          <div className="ai-card-sub">{card.summary}</div>
        </div>
      </div>
      <div className="styling-preview-wrap">{preview}</div>
      <div className="ai-card-foot">
        <button
          type="button"
          className="ai-btn ai-btn-primary ai-btn-block"
          onClick={() => apply.mutate()}
          disabled={apply.isPending || applied || loadingCurrent}
          data-testid="styling-apply"
        >
          {applied ? t('cards.style.applied') : apply.isPending ? t('cards.style.applying') : t('cards.style.apply')}
        </button>
        <a href={SCOPE_TO_ADMIN_TAB[card.scope]} className="ai-btn ai-btn-ghost ai-btn-block" target="_self" rel="noreferrer">
          <i className="pi pi-external-link" aria-hidden="true" /> {t('cards.style.editInAdmin')}
        </a>
      </div>
    </div>
  );
}
