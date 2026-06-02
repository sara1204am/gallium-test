# Header/Footer Presets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add 3 one-click, no-AI header/footer style presets to the report designer, applied from a toolbar popover with live switching, using the report's primary color.

**Architecture:** A pure client-side builder turns a style id + context (primary color, title, logo) into two `CanvasZone`s of real, editable canvas elements. A toolbar popover applies them via two new reducer actions. A `presetId` marker on each zone (cleared automatically whenever the zone's elements are hand-edited) lets the UI replace silently for clean presets and confirm only when the user has customized.

**Tech Stack:** Next.js (App Router) + React, `@ga10/shared` (TS types), PrimeReact (`OverlayPanel`, `Button`, `confirmDialog`), next-intl, Vitest + React Testing Library.

**Spec:** `docs/superpowers/specs/2026-06-02-header-footer-presets-design.md`

**Note (deviation from spec §4.2):** The new `CanvasState`/`CanvasZone` shape has **no zod schema** — `canvasJson` is persisted as a Prisma `Json` column without strict validation. So `presetId` is a **type-only** addition; `presetId` persists automatically. No schema file changes.

---

## File Structure

- **Create** `apps/web/src/components/reports/designer/presets/header-footer-presets.ts` — pure builders + registry + color helper.
- **Create** `apps/web/src/components/reports/designer/presets/header-footer-presets.test.ts` — builder unit tests.
- **Create** `apps/web/src/components/reports/designer/toolbar/HeaderFooterPresetButton.tsx` — toolbar button + popover + apply/confirm logic + `isZoneDirty`.
- **Create** `apps/web/src/components/reports/designer/toolbar/HeaderFooterPresetButton.test.tsx` — component/logic tests.
- **Modify** `packages/shared/src/types/reports.ts` — add `CanvasZone.presetId?`.
- **Modify** `apps/web/src/hooks/useReportCanvas.ts` — 2 new actions + `mapZoneElements` invalidation.
- **Modify** `apps/web/src/hooks/useReportCanvas.test.ts` — reducer tests.
- **Modify** `apps/web/src/components/reports/designer/toolbar/DesignerToolbar.tsx` — mount the button.
- **Modify** `apps/web/messages/en.json` (+ `pnpm i18n:sync` + 6 locale translations).

Run all commands from `apps/web` unless noted. PowerShell chaining: `A; if ($?) { B }`.

---

## Task 1: Add `presetId` to the shared `CanvasZone` type

**Files:**
- Modify: `packages/shared/src/types/reports.ts` (the `CanvasZone` interface, ~line 78)

- [ ] **Step 1: Add the optional field**

In `packages/shared/src/types/reports.ts`, change the `CanvasZone` interface to:

```ts
export interface CanvasZone {
  enabled: boolean;
  height: number;       // in pt — default 40pt ≈ 14 mm
  elements: CanvasElement[];
  // Set to the preset style id ('band' | 'minimal' | 'accent') when this zone
  // was produced by a header/footer preset and has NOT been hand-edited. The
  // reducer clears it on any manual element edit so the UI can tell a clean
  // preset from a customized zone. Absent on blank or user-built zones.
  presetId?: string;
}
```

- [ ] **Step 2: Type-check the shared package**

Run: `pnpm --filter @ga10/shared typecheck` (or from repo root: `pnpm typecheck`)
Expected: PASS (additive optional field; no existing code breaks).

- [ ] **Step 3: Commit**

```powershell
git add packages/shared/src/types/reports.ts
git commit -m "feat(reports): add optional CanvasZone.presetId for header/footer presets"
```

---

## Task 2: Pure preset builder module

**Files:**
- Create: `apps/web/src/components/reports/designer/presets/header-footer-presets.ts`
- Test: `apps/web/src/components/reports/designer/presets/header-footer-presets.test.ts`

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/components/reports/designer/presets/header-footer-presets.test.ts`:

```ts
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm vitest run src/components/reports/designer/presets/header-footer-presets.test.ts`
Expected: FAIL — module `./header-footer-presets` does not exist.

- [ ] **Step 3: Write the implementation**

Create `apps/web/src/components/reports/designer/presets/header-footer-presets.ts`:

```ts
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
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm vitest run src/components/reports/designer/presets/header-footer-presets.test.ts`
Expected: PASS (all cases).

- [ ] **Step 5: Commit**

```powershell
git add apps/web/src/components/reports/designer/presets/header-footer-presets.ts apps/web/src/components/reports/designer/presets/header-footer-presets.test.ts
git commit -m "feat(reports): pure header/footer preset builders (band/minimal/accent)"
```

---

## Task 3: Reducer actions + presetId invalidation

**Files:**
- Modify: `apps/web/src/hooks/useReportCanvas.ts` (action union ~line 45-78; `mapZoneElements` ~line 120-127; reducer switch ~line 175)
- Test: `apps/web/src/hooks/useReportCanvas.test.ts`

- [ ] **Step 1: Write the failing tests**

The existing `apps/web/src/hooks/useReportCanvas.test.ts` already has, at the top:
```ts
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { CanvasElement } from '@ga10/shared';
import { useReportCanvas } from './useReportCanvas';
```
So do NOT re-import `renderHook`, `act`, `describe`, `it`, `expect`, or `useReportCanvas`. Make exactly two edits:

(a) Extend the existing shared-types import to add `CanvasZone`:
```ts
import type { CanvasElement, CanvasZone } from '@ga10/shared';
```

(b) Append this `describe` block at the end of the file:

```ts
function presetZone(presetId: string): CanvasZone {
  return { enabled: true, height: 60, elements: [
    { id: 'h1', type: 'text', x: 40, y: 16, w: 300, h: 24, locked: false, visible: true, props: { content: 'T' } },
  ], presetId };
}

describe('useReportCanvas — header/footer presets', () => {
  it('APPLY_HEADER_FOOTER_PRESET sets both zones with presetId and is undoable', () => {
    const { result } = renderHook(() => useReportCanvas());
    act(() => result.current.dispatch({
      type: 'APPLY_HEADER_FOOTER_PRESET',
      header: presetZone('band'),
      footer: { enabled: true, height: 30, elements: [], presetId: 'band' },
    }));
    expect(result.current.canvasState.header?.presetId).toBe('band');
    expect(result.current.canvasState.footer?.presetId).toBe('band');
    expect(result.current.canUndo).toBe(true);
    act(() => result.current.dispatch({ type: 'UNDO' }));
    expect(result.current.canvasState.header).toBeUndefined();
  });

  it('clears presetId when a header element is edited (manual customization)', () => {
    const { result } = renderHook(() => useReportCanvas());
    act(() => result.current.dispatch({
      type: 'APPLY_HEADER_FOOTER_PRESET',
      header: presetZone('band'),
      footer: { enabled: true, height: 30, elements: [], presetId: 'band' },
    }));
    act(() => result.current.dispatch({
      type: 'UPDATE_ELEMENT', pageId: '__header__', elementId: 'h1', patch: { props: { content: 'Edited' } },
    }));
    expect(result.current.canvasState.header?.presetId).toBeUndefined();
    expect(result.current.canvasState.header?.elements[0]?.props['content']).toBe('Edited');
  });

  it('CLEAR_HEADER_FOOTER empties both zones', () => {
    const { result } = renderHook(() => useReportCanvas());
    act(() => result.current.dispatch({
      type: 'APPLY_HEADER_FOOTER_PRESET',
      header: presetZone('band'),
      footer: { enabled: true, height: 30, elements: [], presetId: 'band' },
    }));
    act(() => result.current.dispatch({ type: 'CLEAR_HEADER_FOOTER' }));
    expect(result.current.canvasState.header?.enabled).toBe(false);
    expect(result.current.canvasState.header?.elements).toHaveLength(0);
    expect(result.current.canvasState.header?.presetId).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run src/hooks/useReportCanvas.test.ts -t "header/footer presets"`
Expected: FAIL — action types not handled (TS error / no-op).

- [ ] **Step 3: Add the action types**

In `apps/web/src/hooks/useReportCanvas.ts`, add to the `CanvasAction` union (after the `REPLACE_CANVAS` line, before `UNDO`):

```ts
  | { type: 'APPLY_HEADER_FOOTER_PRESET'; header: CanvasZone; footer: CanvasZone }
  | { type: 'CLEAR_HEADER_FOOTER' }
```

- [ ] **Step 4: Invalidate presetId in `mapZoneElements`**

Replace the existing `mapZoneElements` function with:

```ts
function mapZoneElements(
  state: CanvasState,
  zone: 'header' | 'footer',
  fn: (elements: CanvasElement[]) => CanvasElement[],
): CanvasState {
  const current: CanvasZone = state[zone] ?? { enabled: true, height: 40, elements: [] };
  // Any manual element edit makes the zone "custom" — drop the preset marker so the
  // UI knows to confirm before a preset overwrites it.
  const { presetId: _dropped, ...rest } = current;
  return { ...state, [zone]: { ...rest, elements: fn(current.elements) } };
}
```

- [ ] **Step 5: Handle the actions in the reducer**

In the reducer `switch`, add these cases (e.g. right after the `REPLACE_CANVAS` case):

```ts
    case 'APPLY_HEADER_FOOTER_PRESET':
      return pushHistory(state, { ...present, header: action.header, footer: action.footer });

    case 'CLEAR_HEADER_FOOTER':
      return pushHistory(state, {
        ...present,
        header: { enabled: false, height: 40, elements: [] },
        footer: { enabled: false, height: 40, elements: [] },
      });
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `pnpm vitest run src/hooks/useReportCanvas.test.ts -t "header/footer presets"`
Expected: PASS. Then run the whole file to confirm no regressions: `pnpm vitest run src/hooks/useReportCanvas.test.ts` → PASS.

- [ ] **Step 7: Commit**

```powershell
git add apps/web/src/hooks/useReportCanvas.ts apps/web/src/hooks/useReportCanvas.test.ts
git commit -m "feat(reports): reducer actions to apply/clear header-footer presets + preset invalidation"
```

---

## Task 4: i18n keys

**Files:**
- Modify: `apps/web/messages/en.json` (add `reports.designer.headerFooter`)
- Then: `pnpm i18n:sync` + translate the new keys in the 6 other locales.

- [ ] **Step 1: Add the English keys**

In `apps/web/messages/en.json`, inside `reports.designer` (which already contains `workspace`, `toolbar`, `onboarding`, `palette`, `shortcuts`, `layers`, `properties`, `canvas`, `elements`, `lineage`, `preview`), add a `headerFooter` object:

```json
"headerFooter": {
  "button": "Header & footer",
  "popoverTitle": "Header & footer style",
  "styleBand": "Corporate band",
  "styleBandDesc": "Solid color bar with logo",
  "styleMinimal": "Minimal editorial",
  "styleMinimalDesc": "Color title with an accent rule",
  "styleAccent": "Side accent",
  "styleAccentDesc": "Side bar with a tinted background",
  "none": "None (blank)",
  "noneDesc": "Remove the header and footer",
  "active": "Active",
  "pageNumberPrefix": "Page ",
  "replaceTitle": "Replace header & footer?",
  "replaceMessage": "This replaces the current header and footer, including your manual edits. Continue?",
  "replaceOk": "Replace",
  "replaceCancel": "Cancel"
}
```

- [ ] **Step 2: Propagate to all locales**

Run: `pnpm i18n:sync`
Expected: `added 16 missing key(s)` for each of ar, de, es, fr, it, pt (the new keys appear as `[TODO] …`).

- [ ] **Step 3: Translate the new keys (es perfect, fr/de/it/pt/ar functional)**

Replace the `[TODO]` values for the 16 keys under `reports.designer.headerFooter` in `es/fr/de/it/pt/ar.json` with real translations. Keep `pageNumberPrefix` natural per language (e.g. es "Página ", fr "Page ", de "Seite ", it "Pagina ", pt "Página ", ar "صفحة "). Preserve no placeholders here (none of these keys use ICU).

Verify zero `[TODO]` remain under headerFooter:
Run (PowerShell):
```powershell
foreach ($f in 'es','fr','de','it','pt','ar') {
  $c = (Select-String -Path "messages/$f.json" -Pattern '\[TODO\][^"]*' | Where-Object { $_.Line -match 'replace|style(Band|Minimal|Accent)|popoverTitle|pageNumberPrefix' }).Count
  Write-Output "$f headerFooter TODO: $c"
}
```
Expected: `0` for every locale.

- [ ] **Step 4: Commit**

```powershell
git add apps/web/messages/en.json apps/web/messages/es.json apps/web/messages/fr.json apps/web/messages/de.json apps/web/messages/it.json apps/web/messages/pt.json apps/web/messages/ar.json
git commit -m "i18n(reports): header/footer preset strings in all 7 locales"
```

---

## Task 5: Toolbar button + popover component

**Files:**
- Create: `apps/web/src/components/reports/designer/toolbar/HeaderFooterPresetButton.tsx`
- Test: `apps/web/src/components/reports/designer/toolbar/HeaderFooterPresetButton.test.tsx`

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/components/reports/designer/toolbar/HeaderFooterPresetButton.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import type { CanvasZone } from '@ga10/shared';
import enMessages from '../../../../../messages/en.json';
import { HeaderFooterPresetOptions, isZoneDirty } from './HeaderFooterPresetButton';

afterEach(() => cleanup());

function renderIntl(ui: ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);
}

describe('isZoneDirty', () => {
  it('is false for empty, disabled, or clean-preset zones', () => {
    expect(isZoneDirty(undefined)).toBe(false);
    expect(isZoneDirty({ enabled: false, height: 40, elements: [] })).toBe(false);
    const cleanPreset: CanvasZone = { enabled: true, height: 60, presetId: 'band',
      elements: [{ id: 'a', type: 'text', x: 0, y: 0, w: 10, h: 10, locked: false, visible: true, props: {} }] };
    expect(isZoneDirty(cleanPreset)).toBe(false);
  });
  it('is true for an enabled zone with elements and no presetId', () => {
    const custom: CanvasZone = { enabled: true, height: 60,
      elements: [{ id: 'a', type: 'text', x: 0, y: 0, w: 10, h: 10, locked: false, visible: true, props: {} }] };
    expect(isZoneDirty(custom)).toBe(true);
  });
});

describe('HeaderFooterPresetOptions', () => {
  it('renders the 3 styles plus None and marks the active one', () => {
    renderIntl(<HeaderFooterPresetOptions activeId="band" onSelect={vi.fn()} primaryColor="#2563eb" />);
    expect(screen.getByText('Corporate band')).toBeInTheDocument();
    expect(screen.getByText('Minimal editorial')).toBeInTheDocument();
    expect(screen.getByText('Side accent')).toBeInTheDocument();
    expect(screen.getByText('None (blank)')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument(); // active badge on band
  });

  it('calls onSelect with the style id when a style is clicked', () => {
    const onSelect = vi.fn();
    renderIntl(<HeaderFooterPresetOptions activeId={null} onSelect={onSelect} primaryColor="#2563eb" />);
    fireEvent.click(screen.getByText('Minimal editorial'));
    expect(onSelect).toHaveBeenCalledWith('minimal');
  });

  it('calls onSelect with null for the None option', () => {
    const onSelect = vi.fn();
    renderIntl(<HeaderFooterPresetOptions activeId="band" onSelect={onSelect} primaryColor="#2563eb" />);
    fireEvent.click(screen.getByText('None (blank)'));
    expect(onSelect).toHaveBeenCalledWith(null);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm vitest run src/components/reports/designer/toolbar/HeaderFooterPresetButton.test.tsx`
Expected: FAIL — module/exports not found.

- [ ] **Step 3: Write the implementation**

Create `apps/web/src/components/reports/designer/toolbar/HeaderFooterPresetButton.tsx`:

```tsx
'use client';
import React, { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { OverlayPanel } from 'primereact/overlaypanel';
import { confirmDialog } from 'primereact/confirmdialog';
import type { CanvasState, CanvasZone } from '@ga10/shared';
import type { CanvasAction } from '@/hooks/useReportCanvas';
import {
  buildHeaderFooterPreset,
  HEADER_FOOTER_PRESETS,
  type HeaderFooterStyle,
} from '../presets/header-footer-presets';

const DEFAULT_PRIMARY = '#2563eb';

/** A zone is "dirty" (user-customized) when it is enabled, has elements, and is not a clean preset. */
export function isZoneDirty(zone?: CanvasZone): boolean {
  return !!zone && zone.enabled && zone.elements.length > 0 && !zone.presetId;
}

interface OptionsProps {
  activeId: HeaderFooterStyle | null;
  onSelect: (id: HeaderFooterStyle | null) => void;
  primaryColor: string;
}

/** Pure option list — rendered inside the popover. Kept separate so it is trivially testable. */
export function HeaderFooterPresetOptions({ activeId, onSelect, primaryColor }: OptionsProps) {
  const t = useTranslations('reports.designer.headerFooter');
  const row = (key: string, active: boolean, onClick: () => void, swatch: React.ReactNode, label: string, desc: string) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left',
        padding: 7, borderRadius: 8, cursor: 'pointer', background: active ? 'var(--color-surface-secondary, #f3f6fd)' : 'transparent',
        border: active ? `1.5px solid ${primaryColor}` : '1px solid var(--color-border, #e5e7eb)',
      }}
    >
      <span style={{ width: 60, height: 42, flexShrink: 0, borderRadius: 4, overflow: 'hidden', border: '1px solid var(--color-border,#e5e7eb)', background: '#fff' }}>{swatch}</span>
      <span style={{ flex: 1 }}>
        <span style={{ display: 'block', fontSize: 12, fontWeight: 600 }}>{label}</span>
        <span style={{ display: 'block', fontSize: 10, color: 'var(--color-muted,#9ca3af)' }}>{desc}</span>
      </span>
      {active && <span style={{ fontSize: 10, fontWeight: 700, color: primaryColor }}>{t('active')}</span>}
    </button>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, width: 290 }}>
      <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.4px', color: 'var(--color-muted,#6b7280)' }}>
        {t('popoverTitle')}
      </div>
      {HEADER_FOOTER_PRESETS.map((p) =>
        row(
          p.id,
          activeId === p.id,
          () => onSelect(p.id),
          <ThumbSwatch style={p.id} primaryColor={primaryColor} />,
          t(p.labelKey),
          t(p.descKey),
        ),
      )}
      {row('none', activeId === null, () => onSelect(null),
        <span style={{ display: 'block', width: '100%', height: '100%', background: 'repeating-linear-gradient(45deg,#fafafa,#fafafa 5px,#fff 5px,#fff 10px)' }} />,
        t('none'), t('noneDesc'))}
    </div>
  );
}

/** Tiny CSS thumbnail per style using the report primary color. */
function ThumbSwatch({ style, primaryColor }: { style: HeaderFooterStyle; primaryColor: string }) {
  if (style === 'band') {
    return (
      <span style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <span style={{ height: 11, background: primaryColor }} />
        <span style={{ flex: 1 }} />
        <span style={{ height: 3, background: primaryColor, margin: '0 4px 3px' }} />
      </span>
    );
  }
  if (style === 'minimal') {
    return (
      <span style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: 5, boxSizing: 'border-box' }}>
        <span style={{ fontSize: 7, fontWeight: 700, color: primaryColor }}>Aa</span>
        <span style={{ height: 2, width: 18, background: primaryColor, marginTop: 2 }} />
        <span style={{ flex: 1 }} />
        <span style={{ borderTop: '1px solid #eee', height: 0 }} />
      </span>
    );
  }
  return (
    <span style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <span style={{ height: 13, display: 'flex', alignItems: 'center', background: 'rgba(0,0,0,0.04)' }}>
        <span style={{ width: 3, height: 9, background: primaryColor, margin: '0 4px' }} />
      </span>
      <span style={{ flex: 1 }} />
    </span>
  );
}

interface ButtonProps {
  canvasState: CanvasState;
  dispatch: React.Dispatch<CanvasAction>;
  templateName: string;
}

export function HeaderFooterPresetButton({ canvasState, dispatch, templateName }: ButtonProps) {
  const t = useTranslations('reports.designer.headerFooter');
  const op = useRef<OverlayPanel>(null);

  const primaryColor = canvasState.theme?.primaryColor ?? DEFAULT_PRIMARY;
  const activeId = (canvasState.header?.presetId as HeaderFooterStyle | undefined) ?? null;

  function applyStyle(id: HeaderFooterStyle | null) {
    const run = () => {
      if (id === null) {
        dispatch({ type: 'CLEAR_HEADER_FOOTER' });
        return;
      }
      const { header, footer } = buildHeaderFooterPreset(id, {
        primaryColor,
        title: templateName,
        subtitle: undefined,
        logoUrl: canvasState.theme?.logoUrl,
        pageNumberPrefix: t('pageNumberPrefix'),
      });
      dispatch({ type: 'APPLY_HEADER_FOOTER_PRESET', header, footer });
    };

    const dirty = isZoneDirty(canvasState.header) || isZoneDirty(canvasState.footer);
    op.current?.hide();
    if (dirty) {
      confirmDialog({
        header: t('replaceTitle'),
        message: t('replaceMessage'),
        acceptLabel: t('replaceOk'),
        rejectLabel: t('replaceCancel'),
        accept: run,
      });
    } else {
      run();
    }
  }

  return (
    <>
      <Button
        type="button"
        size="small"
        text
        severity="secondary"
        icon="pi pi-window-maximize"
        label={t('button')}
        onClick={(e) => op.current?.toggle(e)}
      />
      <OverlayPanel ref={op}>
        <HeaderFooterPresetOptions activeId={activeId} onSelect={applyStyle} primaryColor={primaryColor} />
      </OverlayPanel>
    </>
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm vitest run src/components/reports/designer/toolbar/HeaderFooterPresetButton.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add apps/web/src/components/reports/designer/toolbar/HeaderFooterPresetButton.tsx apps/web/src/components/reports/designer/toolbar/HeaderFooterPresetButton.test.tsx
git commit -m "feat(reports): header/footer preset toolbar button + popover"
```

---

## Task 6: Mount the button in the toolbar

**Files:**
- Modify: `apps/web/src/components/reports/designer/toolbar/DesignerToolbar.tsx`

The toolbar already receives `canvas` (a `UseReportCanvasReturn` with `.canvasState` and `.dispatch`) and `templateName` (passed by `DesignerWorkspace`).

- [ ] **Step 1: Import the button**

At the top of `DesignerToolbar.tsx`, add:

```ts
import { HeaderFooterPresetButton } from './HeaderFooterPresetButton';
```

- [ ] **Step 2: Render it near the existing shared-footer / zone control**

Find the existing zone/footer control in the toolbar's button row (the control wired to `SET_ZONE` for `footer`, tooltip `tt('sharedFooter')`). Immediately after that control, render:

```tsx
<HeaderFooterPresetButton
  canvasState={canvas.canvasState}
  dispatch={canvas.dispatch}
  templateName={templateName}
/>
```

(If the toolbar destructures `canvas` into locals, pass the equivalent `canvasState`/`dispatch` you already have in scope.)

- [ ] **Step 3: Type-check + run the designer toolbar/related tests**

Run: `pnpm typecheck`
Expected: 0 errors.
Run: `pnpm vitest run src/components/reports/designer`
Expected: PASS (no regressions; new tests green).

- [ ] **Step 4: Commit**

```powershell
git add apps/web/src/components/reports/designer/toolbar/DesignerToolbar.tsx
git commit -m "feat(reports): mount header/footer preset button in the designer toolbar"
```

---

## Task 7: Full verification

- [ ] **Step 1: Type-check**

Run: `pnpm typecheck`
Expected: `0 errors`.

- [ ] **Step 2: Run the reports test suite**

Run: `pnpm vitest run src/components/reports src/hooks/useReportCanvas.test.ts`
Expected: all PASS, including the 3 new test files.

- [ ] **Step 3: No `[TODO]` left under headerFooter**

Run (PowerShell):
```powershell
foreach ($f in 'es','fr','de','it','pt','ar') {
  $lines = Get-Content "apps/web/messages/$f.json"
  $i = ($lines | Select-String -Pattern '"headerFooter"').LineNumber
  Write-Output "$f headerFooter present at line: $i"
}
Select-String -Path "apps/web/messages/*.json" -Pattern '"headerFooter"' | Measure-Object | Select-Object -ExpandProperty Count
```
Expected: `headerFooter` present in all 7 files; manual spot-check shows no `[TODO]` in that block.

- [ ] **Step 4: Manual smoke test (optional, via /run or pnpm dev)**

Open a template in the designer → click **Header & footer** in the toolbar → pick **Corporate band** → header/footer appear using the report primary color → switch to **Minimal** (silent replace) → edit the header title text → pick **Side accent** → a confirm dialog appears → confirm → accent applied → **None (blank)** clears both. Undo (Ctrl+Z) reverts each step.

- [ ] **Step 5: Final commit (if any cleanup)**

```powershell
git add -A
git commit -m "chore(reports): finalize header/footer presets"
```

---

## Self-Review notes (for the implementer)

- **Spec coverage:** 3 styles (Task 2) · toolbar popover + live apply + switch (Task 5/6) · primary color from report theme w/ fallback (Task 5) · presetId clean-detection + confirm-on-dirty (Tasks 3+5) · blank stays blank — nothing auto-applies (presets are opt-in; wizard untouched) · elements title/subtitle/logo/date/page-number (Task 2) · i18n in 7 languages (Task 4) · tests (Tasks 2/3/5). ✅
- **Subtitle source:** `DesignerWorkspace`/`DesignerToolbar` do not currently thread the template description, so `applyStyle` passes `subtitle: undefined` (the subtitle element is omitted). If a description becomes available later, thread it as `templateDescription` and pass it as `subtitle` — the builder already supports it.
- **page-number prefix:** localized via `t('pageNumberPrefix')` and stored as element data (the existing `PageNumberElement` honors `props.prefix`).
- **Type names are consistent across tasks:** `HeaderFooterStyle`, `PresetContext`, `buildHeaderFooterPreset`, `HEADER_FOOTER_PRESETS`, `isZoneDirty`, `HeaderFooterPresetOptions`, `HeaderFooterPresetButton`, actions `APPLY_HEADER_FOOTER_PRESET` / `CLEAR_HEADER_FOOTER`.
