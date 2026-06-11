import type { CSSProperties, ReactNode } from 'react';

/**
 * Inline SVG icon set — PrimeIcons-style stroke glyphs. Ported 1:1 from the
 * auth-modules prototype (`components/icons.jsx`). Kept as a self-contained set
 * so the auth surfaces render identically to the visual baselines regardless of
 * the PrimeIcons font having loaded.
 */
const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

const PATHS: Record<string, ReactNode> = {
  envelope: (
    <>
      <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
      <path d="M3 6l9 6 9-6" />
    </>
  ),
  lock: (
    <>
      <rect x="4.5" y="10.5" width="15" height="10" rx="2" />
      <path d="M8 10.5V7a4 4 0 1 1 8 0v3.5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M9.9 5.2A9.6 9.6 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3 3.6M6.4 7.4A16.7 16.7 0 0 0 2.5 12S6 19 12 19a9.3 9.3 0 0 0 3.6-.7" />
      <path d="M3 3l18 18" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  checkSm: <path d="M4 8.5l3 3 6-6.5" />,
  arrowLeft: <path d="M15 5l-7 7 7 7" />,
  arrowRight: <path d="M9 5l7 7-7 7" />,
  key: (
    <>
      <circle cx="8" cy="14" r="4.2" />
      <path d="M11 11l8-8 2 2-2 2 1.5 1.5M17 6l1.5 1.5" />
    </>
  ),
  fingerprint: (
    <>
      <path d="M12 5.5a6.5 6.5 0 0 0-6.5 6.5v1M18.5 13v-1A6.5 6.5 0 0 0 15 6.2M8.7 18.5A8 8 0 0 1 8 13a4 4 0 0 1 8 0c0 1.5 0 3 .5 4.5M12 13v3.5M9 13a3 3 0 0 1 6 0" />
    </>
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5M12 16h.01" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.7h.01" />
    </>
  ),
  warning: (
    <>
      <path d="M12 3.5L21 19H3L12 3.5Z" />
      <path d="M12 9.5v4M12 16.5h.01" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 2.5 15.4 0 18M12 3c-2.5 2.6-2.5 15.4 0 18" />
    </>
  ),
  x: <path d="M6 6l12 12M18 6L6 18" />,
  spark: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18" />,
  shield: (
    <>
      <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3Z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
  chevronDown: <path d="M5 9l7 7 7-7" />,
  refresh: (
    <>
      <path d="M3.5 12a8.5 8.5 0 0 1 14.5-6M20.5 12A8.5 8.5 0 0 1 6 18" />
      <path d="M18 3v4h-4M6 21v-4h4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
};

export type IconName = keyof typeof PATHS;

interface IconProps {
  name: IconName | string;
  size?: number;
  strokeWidth?: number;
  style?: CSSProperties;
  className?: string;
}

export function Icon({ name, size = 18, strokeWidth, style, className }: IconProps) {
  const body = PATHS[name];
  if (!body) return null;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      {...STROKE}
      strokeWidth={strokeWidth ?? STROKE.strokeWidth}
      style={style}
      className={className}
      aria-hidden="true"
    >
      {body}
    </svg>
  );
}
