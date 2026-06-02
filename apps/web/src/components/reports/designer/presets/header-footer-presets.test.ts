import { describe, it, expect } from 'vitest';
import {
  buildHeaderFooterPreset,
  HEADER_FOOTER_PRESETS,
  lighten,
  type PresetContext,
} from './header-footer-presets';

const ctx: PresetContext = {
  primaryColor: '#2563eb',
  title: 'Monthly report',
  subtitle: 'A subtitle',
  logoUrl: 'https://example.com/logo.png',
  pageNumberPrefix: 'Page ',
};

const PAGE_W = 595;

describe('header-footer-presets', () => {
  it('exposes exactly 3 presets with stable ids', () => {
    expect(HEADER_FOOTER_PRESETS.map((p) => p.id)).toEqual(['band', 'minimal', 'accent']);
    for (const p of HEADER_FOOTER_PRESETS) expect(typeof p.labelKey).toBe('string');
  });

  it.each(['band', 'minimal', 'accent'] as const)('builds enabled zones tagged with presetId for %s', (style) => {
    const { header, footer } = buildHeaderFooterPreset(style, ctx);
    expect(header.enabled).toBe(true);
    expect(footer.enabled).toBe(true);
    expect(header.presetId).toBe(style);
    expect(footer.presetId).toBe(style);
    expect(header.height).toBeGreaterThan(0);
    expect(footer.height).toBeGreaterThan(0);
  });

  it.each(['band', 'minimal', 'accent'] as const)('includes title, logo, date binding and page-number for %s', (style) => {
    const { header, footer } = buildHeaderFooterPreset(style, ctx);
    // Title text carries the template name.
    expect(header.elements.some((e) => e.type === 'text' && e.props['content'] === 'Monthly report')).toBe(true);
    // Subtitle present when provided.
    expect(header.elements.some((e) => e.type === 'text' && e.props['content'] === 'A subtitle')).toBe(true);
    // Logo image carries the url.
    expect(header.elements.some((e) => e.type === 'image' && e.props['src'] === 'https://example.com/logo.png')).toBe(true);
    // Footer: generated date is a text element bound to currentDate.
    expect(footer.elements.some((e) => e.type === 'text' && e.binding === 'currentDate' && e.props['format'] === 'date')).toBe(true);
    // Footer: page number element with n/total format and localized prefix.
    const pn = footer.elements.find((e) => e.type === 'page-number');
    expect(pn).toBeDefined();
    expect(pn!.props['format']).toBe('n/total');
    expect(pn!.props['prefix']).toBe('Page ');
  });

  it('omits the subtitle element when subtitle is empty', () => {
    const { header } = buildHeaderFooterPreset('minimal', { ...ctx, subtitle: '' });
    expect(header.elements.some((e) => e.type === 'text' && e.props['content'] === '')).toBe(false);
  });

  it('applies the primary color and keeps all elements within page width', () => {
    const { header, footer } = buildHeaderFooterPreset('band', ctx);
    // The band header has a shape filled with the primary color.
    expect(header.elements.some((e) => e.type === 'shape' && e.style?.backgroundColor === '#2563eb')).toBe(true);
    for (const e of [...header.elements, ...footer.elements]) {
      expect(e.x).toBeGreaterThanOrEqual(0);
      expect(e.x + e.w).toBeLessThanOrEqual(PAGE_W);
      expect(e.y).toBeGreaterThanOrEqual(0);
    }
  });

  it('uses an empty logo src when no logoUrl is given (placeholder in editor)', () => {
    const { header } = buildHeaderFooterPreset('band', { ...ctx, logoUrl: undefined });
    expect(header.elements.some((e) => e.type === 'image' && e.props['src'] === '')).toBe(true);
  });

  it('lighten mixes a hex color toward white', () => {
    expect(lighten('#000000', 0.5)).toBe('#808080');
    expect(lighten('#2563eb', 1)).toBe('#ffffff');
    expect(lighten('#2563eb', 0)).toBe('#2563eb');
  });
});
