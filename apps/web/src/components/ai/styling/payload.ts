// Pure mapping from an LLM-proposed AgentStyleCard to the admin PUT payload.
// Extracted from StylingCard.tsx so it can be unit-tested without DOM.
import type { AgentStyleCard } from '@ga10/shared';

export type AdminAllSettings = {
  themes: {
    defaultId: string;
    mode: 'light' | 'dark';
    customColors: Record<string, string>;
  };
  language: { locale: string };
  branding: {
    logoH: string | null;
    logoV: string | null;
    favicon: string | null;
    faviconSizes: Record<string, string> | null;
    preset: string | null;
    platformName: string;
  };
  login: {
    layout: 'split-left' | 'split-right' | 'fullbg-modal' | 'solid-color-modal';
    solidColor: string;
    overlayText: string;
    imageUrls: string[];
    showPasskey: boolean;
    showForgot: boolean;
    showRemember: boolean;
    showBeneficiary: boolean;
  };
  portal: {
    layout: 'split-card' | 'centered-card';
    gradientFrom: string;
    gradientTo: string;
    imageKeys: string[];
    imageUrls: string[];
    overlayText: string;
    showSignup: boolean;
  };
};

const HEX = /^#[0-9a-fA-F]{6}$/;
function isHex(v: unknown): v is string {
  return typeof v === 'string' && HEX.test(v);
}

export function buildPayload(
  scope: AgentStyleCard['scope'],
  card: AgentStyleCard,
  current: AdminAllSettings | undefined,
): unknown {
  if (scope === 'theme') {
    const tokens = card.tokens ?? {};
    const fallback = current?.themes.customColors;
    return {
      defaultId: 'custom' as const,
      mode: (card.mode === 'dark' ? 'dark' : 'light') as 'light' | 'dark',
      customColors: {
        primary: isHex(tokens.primary) ? tokens.primary : (fallback?.primary ?? '#2563eb'),
        primaryFg: isHex(tokens.primaryFg) ? tokens.primaryFg : (fallback?.primaryFg ?? '#ffffff'),
        bg: isHex(tokens.bg) ? tokens.bg : (fallback?.bg ?? '#ffffff'),
        fg: isHex(tokens.fg) ? tokens.fg : (fallback?.fg ?? '#0a0a0a'),
        border: isHex(tokens.border) ? tokens.border : (fallback?.border ?? '#e5e5e5'),
        muted: isHex(tokens.muted) ? tokens.muted : (fallback?.muted ?? '#737373'),
        danger: isHex(tokens.danger) ? tokens.danger : (fallback?.danger ?? '#dc2626'),
        radius: typeof tokens.radius === 'string' && tokens.radius.length > 0 ? tokens.radius : (fallback?.radius ?? '0.5rem'),
      },
    };
  }

  if (scope === 'branding') {
    const cur = current?.branding;
    return {
      logoHKey: cur?.logoH ?? null,
      logoVKey: cur?.logoV ?? null,
      faviconKey: cur?.favicon ?? null,
      platformName: typeof card.platformName === 'string' && card.platformName.length > 0
        ? card.platformName
        : (cur?.platformName ?? 'Gallium'),
      presetId: card.presetId ? card.presetId : (cur?.preset ?? null),
    };
  }

  if (scope === 'login') {
    const cur = current?.login;
    const validLayouts = ['split-left', 'split-right', 'fullbg-modal', 'solid-color-modal'] as const;
    const layout: typeof validLayouts[number] = card.layout && (validLayouts as readonly string[]).includes(card.layout)
      ? (card.layout as typeof validLayouts[number])
      : (cur?.layout ?? 'split-right');
    return {
      layout,
      solidColor: isHex(card.solidColor) ? card.solidColor : (cur?.solidColor ?? '#2563eb'),
      overlayText: typeof card.overlayText === 'string' ? card.overlayText : (cur?.overlayText ?? ''),
      imageKeys: [], // server expects storage keys; the card never carries them
      showPasskey: cur?.showPasskey ?? true,
      showForgot: cur?.showForgot ?? true,
      showRemember: cur?.showRemember ?? true,
      showBeneficiary: cur?.showBeneficiary ?? true,
    };
  }

  // portal
  const cur = current?.portal;
  const validLayouts = ['split-card', 'centered-card'] as const;
  const layout: typeof validLayouts[number] = card.layout && (validLayouts as readonly string[]).includes(card.layout)
    ? (card.layout as typeof validLayouts[number])
    : (cur?.layout ?? 'split-card');
  return {
    layout,
    gradientFrom: isHex(card.gradientFrom) ? card.gradientFrom : (cur?.gradientFrom ?? '#2563eb'),
    gradientTo: isHex(card.gradientTo) ? card.gradientTo : (cur?.gradientTo ?? '#172554'),
    imageKeys: [],
    overlayText: typeof card.overlayText === 'string' ? card.overlayText : (cur?.overlayText ?? ''),
    showSignup: typeof card.showSignup === 'boolean' ? card.showSignup : (cur?.showSignup ?? true),
  };
}
