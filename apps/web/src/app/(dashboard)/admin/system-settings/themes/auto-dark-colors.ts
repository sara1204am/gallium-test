// HSL-based auto-derivation of dark-mode tokens from light tokens.
// Mirrors handoff prototype `admin/theme-tab.jsx`.
interface Tokens {
  primary: string;
  primaryFg: string;
  bg: string;
  fg: string;
  border: string;
  muted: string;
  danger: string;
  radius: string;
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const m = hex.replace('#', '');
  const r = parseInt(m.slice(0, 2), 16) / 255;
  const g = parseInt(m.slice(2, 4), 16) / 255;
  const b = parseInt(m.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function hslToHex(h: number, s: number, l: number): string {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const toHex = (x: number) => Math.round(255 * x).toString(16).padStart(2, '0');
  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
}

export function autoDarkColors(light: Tokens): Tokens {
  const p = hexToHsl(light.primary);
  return {
    primary: hslToHex(p.h, Math.min(p.s + 5, 90), Math.min(p.l + 15, 75)),
    primaryFg: '#0f172a',
    bg: hslToHex(p.h, 30, 8),
    fg: '#e2e8f0',
    border: hslToHex(p.h, 20, 22),
    muted: hslToHex(p.h, 15, 60),
    danger: light.danger,
    radius: light.radius,
  };
}
