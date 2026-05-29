'use client';

import type { CSSProperties } from 'react';

export type BrandingPreset = 'filled' | 'outline' | 'gradient' | 'mono' | 'rounded' | 'sharp';

interface PresetLogoMarkProps {
  preset: BrandingPreset;
  size: number;
  letter?: string;
}

/**
 * Renders one of the 6 preset brand marks at the given pixel size. Mirrors
 * the visual variations defined by the Branding tab's preset cards so the
 * sidebar / login fallbacks stay in sync without re-implementing the SVG.
 */
export function PresetLogoMark({ preset, size, letter = 'G' }: PresetLogoMarkProps) {
  const fontSize = Math.max(10, Math.round(size * 0.55));
  const radius = Math.max(3, Math.round(size * 0.16));
  const borderWidth = Math.max(1.5, size * 0.04);
  const base: CSSProperties = {
    width: size,
    height: size,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: 700,
    fontSize,
    lineHeight: 1,
    flexShrink: 0,
    userSelect: 'none',
  };

  switch (preset) {
    case 'filled':
      return <span style={{ ...base, background: '#2563eb', color: '#fff', borderRadius: radius }}>{letter}</span>;
    case 'outline':
      return (
        <span style={{ ...base, background: 'transparent', color: '#2563eb', border: `${borderWidth}px solid #2563eb`, borderRadius: radius }}>
          {letter}
        </span>
      );
    case 'gradient':
      return (
        <span style={{ ...base, background: 'linear-gradient(135deg,#2563eb,#7c3aed)', color: '#fff', borderRadius: radius }}>
          {letter}
        </span>
      );
    case 'mono':
      return <span style={{ ...base, background: '#1e293b', color: '#fff', borderRadius: radius }}>{letter}</span>;
    case 'rounded':
      return (
        <span style={{ ...base, background: '#eff6ff', color: '#2563eb', border: `${borderWidth}px solid #2563eb`, borderRadius: '50%' }}>
          {letter}
        </span>
      );
    case 'sharp':
      return (
        <span style={{ ...base, background: '#0f172a', color: '#38bdf8', borderRadius: 0, position: 'relative' }}>
          {letter}
          <span
            style={{
              position: 'absolute',
              top: Math.max(2, size * 0.08),
              right: Math.max(2, size * 0.08),
              width: Math.max(3, size * 0.1),
              height: Math.max(3, size * 0.1),
              background: '#2563eb',
            }}
          />
        </span>
      );
  }
}
