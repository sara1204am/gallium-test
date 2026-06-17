import type { CanvasElement, CanvasZone } from '@ga10/shared';

// Page geometry (A4 portrait, pt) — mirrors server/reports/layout/auto-layout.ts.
const PAGE_W = 595;
const MARGIN = 40;
const PRINT_X = MARGIN;            // 40
const PRINT_W = PAGE_W - MARGIN * 2; // 515
const HEADER_H = 60;
const FOOTER_H = 30;
const GRAY = '#9ca3af';
const HAIRLINE = '#e5e7eb';
const DARK = '#111827';

export type HeaderFooterStyle = 'band' | 'minimal' | 'accent';

export interface PresetContext {
  /** Report primary color (canvasState.theme?.primaryColor), fallback handled by caller. */
  primaryColor: string;
  /** Header title text — the template name. */
  title: string;
  /** Optional header subtitle; the subtitle element is omitted when empty. */
  subtitle?: string;
  /** Optional logo URL (canvasState.theme?.logoUrl); empty → editor placeholder. */
  logoUrl?: string;
  /** Localized page-number prefix, e.g. "Page " / "Página ". */
  pageNumberPrefix: string;
}

let _seq = 0;
function nextId(kind: string): string {
  _seq += 1;
  return `hf-${kind}-${_seq}-${crypto.randomUUID().slice(0, 8)}`;
}

function el(
  type: CanvasElement['type'],
  x: number, y: number, w: number, h: number,
  props: Record<string, unknown>,
  style: CanvasElement['style'] = {},
  binding?: string,
): CanvasElement {
  return {
    id: nextId(type), type, x, y, w, h, locked: false, visible: true, props, style,
    ...(binding ? { binding } : {}),
  };
}

/** Mix a #rrggbb color toward white. amount 0 = original, 1 = white. */
export function lighten(hex: string, amount: number): string {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  const r = (n >> 16) & 0xff, g = (n >> 8) & 0xff, b = n & 0xff;
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  const to2 = (c: number) => mix(c).toString(16).padStart(2, '0');
  return `#${to2(r)}${to2(g)}${to2(b)}`;
}

function zone(height: number, elements: CanvasElement[], presetId: HeaderFooterStyle): CanvasZone {
  return { enabled: true, height, elements, presetId };
}

// Footer is structurally identical across styles (date left, page number right) so
// the visual identity lives in the header. `rule` optionally draws a top line.
function footer(ctx: PresetContext, color: string, rule?: { color: string; h: number }): CanvasZone {
  const elements: CanvasElement[] = [];
  if (rule) elements.push(el('shape', PRINT_X, 0, PRINT_W, rule.h, {}, { backgroundColor: rule.color }));
  elements.push(el('text', PRINT_X, 9, 280, 14, { format: 'date' }, { fontSize: 9, color }, 'currentDate'));
  elements.push(el('page-number', PRINT_X + 315, 9, PRINT_W - 315, 14,
    { format: 'n/total', prefix: ctx.pageNumberPrefix }, { fontSize: 9, color, textAlign: 'right' }));
  return zone(FOOTER_H, elements, 'band'); // presetId overwritten by caller via build()
}

function subtitleEl(ctx: PresetContext, x: number, y: number, w: number, color: string): CanvasElement[] {
  return ctx.subtitle ? [el('text', x, y, w, 12, { content: ctx.subtitle }, { fontSize: 9, color })] : [];
}

function logoEl(ctx: PresetContext): CanvasElement {
  return el('image', 470, 16, 85, 28, { src: ctx.logoUrl ?? '' }, {});
}

function buildBand(ctx: PresetContext): { header: CanvasZone; footer: CanvasZone } {
  const pc = ctx.primaryColor;
  const header = zone(HEADER_H, [
    el('shape', 0, 0, PAGE_W, HEADER_H, { role: 'headerBand' }, { backgroundColor: pc }),
    el('text', PRINT_X, 16, 360, 24, { content: ctx.title }, { fontSize: 18, fontWeight: 'bold', color: '#ffffff' }),
    ...subtitleEl(ctx, PRINT_X, 40, 360, '#ffffff'),
    logoEl(ctx),
  ], 'band');
  const f = footer(ctx, GRAY, { color: pc, h: 2 });
  return { header, footer: { ...f, presetId: 'band' } };
}

function buildMinimal(ctx: PresetContext): { header: CanvasZone; footer: CanvasZone } {
  const pc = ctx.primaryColor;
  const header = zone(HEADER_H, [
    el('text', PRINT_X, 16, 400, 24, { content: ctx.title }, { fontSize: 18, fontWeight: 'bold', color: pc }),
    ...subtitleEl(ctx, PRINT_X, 40, 400, GRAY),
    el('shape', PRINT_X, 54, 46, 2, {}, { backgroundColor: pc }),
    logoEl(ctx),
  ], 'minimal');
  const f = footer(ctx, GRAY, { color: HAIRLINE, h: 1 });
  return { header, footer: { ...f, presetId: 'minimal' } };
}

function buildAccent(ctx: PresetContext): { header: CanvasZone; footer: CanvasZone } {
  const pc = ctx.primaryColor;
  const header = zone(HEADER_H, [
    el('shape', 0, 0, PAGE_W, HEADER_H, {}, { backgroundColor: lighten(pc, 0.92) }),
    el('shape', PRINT_X, 14, 4, 32, {}, { backgroundColor: pc }),
    el('text', PRINT_X + 16, 16, 360, 24, { content: ctx.title }, { fontSize: 17, fontWeight: 'bold', color: DARK }),
    ...subtitleEl(ctx, PRINT_X + 16, 40, 360, GRAY),
    logoEl(ctx),
  ], 'accent');
  const f = footer(ctx, GRAY);
  return { header, footer: { ...f, presetId: 'accent' } };
}

export function buildHeaderFooterPreset(
  style: HeaderFooterStyle,
  ctx: PresetContext,
): { header: CanvasZone; footer: CanvasZone } {
  switch (style) {
    case 'band': return buildBand(ctx);
    case 'minimal': return buildMinimal(ctx);
    case 'accent': return buildAccent(ctx);
  }
}

export const HEADER_FOOTER_PRESETS: ReadonlyArray<{
  id: HeaderFooterStyle;
  labelKey: string;
  descKey: string;
}> = [
  { id: 'band', labelKey: 'styleBand', descKey: 'styleBandDesc' },
  { id: 'minimal', labelKey: 'styleMinimal', descKey: 'styleMinimalDesc' },
  { id: 'accent', labelKey: 'styleAccent', descKey: 'styleAccentDesc' },
];
