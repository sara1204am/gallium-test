import { describe, expect, it } from 'vitest';
import { buildPayload } from './payload';
import type { AgentStyleCard } from '@ga10/shared';
import type { AdminAllSettings } from './payload';

const baseCurrent: AdminAllSettings = {
  themes: { defaultId: 'custom', mode: 'light', customColors: { primary: '#111111', primaryFg: '#222222', bg: '#333333', fg: '#444444', border: '#555555', muted: '#666666', danger: '#777777', radius: '4px' } },
  language: { locale: 'en' },
  branding: { logoH: null, logoV: null, favicon: null, faviconSizes: null, preset: null, platformName: 'X' },
  login: { layout: 'split-right', solidColor: '#000000', overlayText: '', imageUrls: [], showPasskey: true, showForgot: true, showRemember: true, showBeneficiary: true },
  portal: { layout: 'split-card', gradientFrom: '#000000', gradientTo: '#111111', imageKeys: [], imageUrls: [], overlayText: '', showSignup: true },
};

describe('buildPayload', () => {
  it('builds a theme payload with the proposed tokens and mode', () => {
    const card: AgentStyleCard = {
      type: 'style',
      scope: 'theme',
      summary: 'go orange',
      mode: 'dark',
      tokens: { primary: '#ff6b35', primaryFg: '#ffffff', bg: '#0a0a0a', fg: '#fafafa', border: '#262626', muted: '#737373', danger: '#ef4444', radius: '0.5rem' },
    };
    const p = buildPayload(card.scope, card, undefined) as { defaultId: string; mode: string; customColors: Record<string, string> };
    expect(p).toEqual({
      defaultId: 'custom',
      mode: 'dark',
      customColors: card.tokens,
    });
  });

  it('falls back to current settings when the LLM omits tokens', () => {
    const card: AgentStyleCard = { type: 'style', scope: 'theme', summary: 'x', mode: 'light', tokens: { primary: '#ff0000' } };
    const p = buildPayload(card.scope, card, baseCurrent) as { customColors: Record<string, string> };
    expect(p.customColors.primary).toBe('#ff0000'); // proposed wins
    expect(p.customColors.primaryFg).toBe('#222222'); // fallback
  });

  it('builds a branding payload merging with current settings', () => {
    const card: AgentStyleCard = { type: 'style', scope: 'branding', summary: 'rename', platformName: 'Acme' };
    const current = { ...baseCurrent, branding: { ...baseCurrent.branding, logoH: 'hkey', logoV: 'vkey', favicon: 'fkey', platformName: 'OldName' } };
    const p = buildPayload(card.scope, card, current) as Record<string, unknown>;
    expect(p).toEqual({
      logoHKey: 'hkey',
      logoVKey: 'vkey',
      faviconKey: 'fkey',
      platformName: 'Acme',
      presetId: null,
    });
  });

  it('builds a login payload with layout and solidColor', () => {
    const card: AgentStyleCard = { type: 'style', scope: 'login', summary: 'x', layout: 'solid-color-modal', solidColor: '#1e3a8a' };
    const p = buildPayload(card.scope, card, undefined) as { layout: string; solidColor: string };
    expect(p).toMatchObject({ layout: 'solid-color-modal', solidColor: '#1e3a8a' });
  });

  it('builds a portal payload with gradient', () => {
    const card: AgentStyleCard = { type: 'style', scope: 'portal', summary: 'x', layout: 'split-card', gradientFrom: '#10b981', gradientTo: '#0ea5e9', showSignup: false };
    const p = buildPayload(card.scope, card, undefined) as Record<string, unknown>;
    expect(p).toEqual({
      layout: 'split-card',
      gradientFrom: '#10b981',
      gradientTo: '#0ea5e9',
      imageKeys: [],
      overlayText: '',
      showSignup: false,
    });
  });

  it('rejects an invalid hex color in tokens (treated as missing, falls back)', () => {
    const card: AgentStyleCard = { type: 'style', scope: 'theme', summary: 'x', mode: 'light', tokens: { primary: 'red' } };
    const p = buildPayload(card.scope, card, baseCurrent) as { customColors: { primary: string } };
    expect(p.customColors.primary).toBe('#111111');
  });

  it('rejects an out-of-enum login layout (falls back to split-right)', () => {
    const card: AgentStyleCard = { type: 'style', scope: 'login', summary: 'x', layout: 'unicorn' };
    const p = buildPayload(card.scope, card, undefined) as { layout: string };
    expect(p.layout).toBe('split-right');
  });

  it('always sets defaultId=custom for theme scope', () => {
    const card: AgentStyleCard = { type: 'style', scope: 'theme', summary: 'x', mode: 'light', tokens: {} };
    const p = buildPayload(card.scope, card, undefined) as { defaultId: string };
    expect(p.defaultId).toBe('custom');
  });
});
