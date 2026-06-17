# Design — Header/Footer Presets in the Report Designer

**Date:** 2026-06-02
**Branch:** `feat/reports-development`
**Status:** Approved (brainstorming) — ready for implementation planning

## 1. Overview

Add **3 pre-built, elegant header/footer styles** to the report designer so a user can apply a polished page header and footer with a single click — no AI required — and switch between them live to see how each looks in the template. This speeds up creation for users who don't want to design a header/footer from scratch.

The presets produce **real, editable canvas elements** (`text`, `image`, `page-number`) using the report's primary color, so they render in both the frontend (`@react-pdf`) and backend (Puppeteer) engines and can be freely edited or moved afterward.

## 2. Goals / Non-goals

**Goals**
- 3 selectable header/footer styles, applied with one click, switchable live.
- Use the report's primary color so the look matches the template's brand.
- Elements are standard, editable canvas elements (not a locked/special block).
- Fully internationalized across the 7 supported languages.

**Non-goals**
- No AI involvement (this is the explicit no-AI alternative to the AI layout generator).
- A "blank canvas" stays blank — presets are opt-in, never auto-applied.
- No hash/QR/verification elements in the presets (title, subtitle, logo, generated date, page number are sufficient).
- Not changing the wizard "blank canvas" path, nor the AI layout generator.
- Not generalizing the AI auto-layout engine's header/footer (we keep these independent — Approach A, not B).

## 3. The 3 styles

All mockups use a sample primary color (`#2563eb`); the real color comes from the report theme.

1. **Banda corporativa (`band`)** — solid primary-color header bar with white title + logo; footer with a thin primary rule, generated date and page number. Bold, institutional.
2. **Minimalista editorial (`minimal`)** — white header, title in primary color with a short primary accent rule underneath; footer in subtle gray with organization/date/page, hairline top border. Clean, elegant.
3. **Acento lateral (`accent`)** — header with a vertical primary accent bar on the left over a tinted background, title + logo; footer centered with small accent dots. Modern, soft.

Plus a **"Ninguno" (none)** option that clears the header and footer back to blank.

## 4. Architecture (Approach A — client-side pure module)

### 4.1 Preset module (new, pure)
`apps/web/src/components/reports/designer/presets/header-footer-presets.ts`

```ts
export type HeaderFooterStyle = 'band' | 'minimal' | 'accent';

export interface PresetContext {
  primaryColor: string;   // from canvasState.theme?.primaryColor, fallback '#2563eb'
  title: string;          // template name
  subtitle?: string;      // template description (omitted if empty)
  logoUrl?: string;       // canvasState.theme?.logoUrl
}

export function buildHeaderFooterPreset(
  style: HeaderFooterStyle,
  ctx: PresetContext,
): { header: CanvasZone; footer: CanvasZone };

export const HEADER_FOOTER_PRESETS: ReadonlyArray<{
  id: HeaderFooterStyle;
  labelKey: string;          // i18n key
  build: (ctx: PresetContext) => { header: CanvasZone; footer: CanvasZone };
}>;
```

- Pure, no React/server dependency → trivially testable and instant.
- Geometry mirrors `apps/web/src/server/reports/layout/auto-layout.ts`: A4 595pt wide, margins 40pt, printable width 515pt. Header height ~56pt, footer height ~30pt.
- Each returned `CanvasZone` carries `presetId = style` (see 4.2) so the UI can tell a clean preset from a hand-edited zone.

### 4.2 Shared type change (additive)
`packages/shared/src/types/reports.ts` — add optional field to `CanvasZone`:

```ts
export interface CanvasZone {
  enabled: boolean;
  height: number;
  elements: CanvasElement[];
  presetId?: string; // marks a zone as a clean, unedited preset
}
```

And the matching zod schema (`packages/shared/src/schemas/...`) gets an optional `presetId: z.string().optional()`. Backward-compatible: existing canvases without the field parse unchanged.

### 4.3 Reducer / state (`useReportCanvas`)
- `APPLY_HEADER_FOOTER_PRESET { header: CanvasZone; footer: CanvasZone }` — sets `state.header` and `state.footer` (both carrying `presetId`); recorded in the undo/redo history.
- `CLEAR_HEADER_FOOTER` — empties/disables both zones (the "Ninguno" option); recorded in history.
- **presetId invalidation:** the existing actions that mutate elements inside the header/footer zones (add / move / resize / delete / edit an element within a zone) must clear `presetId` on the affected zone. This is what lets the UI detect "edited by hand" vs "clean preset". (Implementation note: enumerate the zone-targeting reducer cases during planning.)

### 4.4 UI component
`apps/web/src/components/reports/designer/toolbar/HeaderFooterPresetButton.tsx`
- A toolbar button "Encabezado/pie" that opens a PrimeReact `OverlayPanel` popover listing the 3 styles (small CSS/SVG thumbnails using the report's primary color) + a "Ninguno" entry.
- The currently applied style (`state.header?.presetId`) is shown as active.
- On click of a style:
  1. Build `PresetContext` from `canvasState.theme?.primaryColor` (fallback `#2563eb`), the template name, the template description, and `canvasState.theme?.logoUrl`.
  2. Build the zones via `buildHeaderFooterPreset`.
  3. If either current zone is **dirty** (enabled, has elements, and no `presetId`), show a confirm dialog (`reports.designer.headerFooter.replaceConfirm`); otherwise apply directly.
  4. Dispatch `APPLY_HEADER_FOOTER_PRESET`.
- On click of "Ninguno": same dirty-check, then dispatch `CLEAR_HEADER_FOOTER`.
- Mounted in `DesignerToolbar.tsx`, near the existing "shared footer" control.

## 5. Per-style element specification

Each preset emits these elements (positioned inside the zone bounds):

| Datum | Element | Notes |
|---|---|---|
| Title | `text` | `props.content` = template name; color/size per style |
| Subtitle | `text` | `props.content` = template description; omitted entirely if empty |
| Logo | `image` | `props.src` = `theme.logoUrl ?? ''` — empty shows the editor "drag image/URL" placeholder and renders nothing in the PDF |
| Generated date | `text` | `binding: 'currentDate'`, `props.format: 'date'`; visible prefix per style |
| Page number | `page-number` | `props.format: 'n/total'`, localized prefix ("Página "/"Page ") |

- Primary color comes from `canvasState.theme.primaryColor` (independent of the app UI theme so the PDF is deterministic), fallback `#2563eb`.
- Style-specific layout (band bar, minimal accent rule, accent sidebar) is expressed via element `x/y/w/h`, `style` (color, background, border) and `shape`/background elements where needed — same primitives the auto-layout engine already uses.

## 6. Edge cases

- **Blank stays blank:** the wizard "blank canvas" path is untouched; no preset is auto-applied.
- **Switching presets:** silent replace, because the previous zone carries a `presetId` (clean).
- **Dirty zones:** confirm only when a zone is `enabled`, has `elements`, and has no `presetId`.
- **Missing logo:** placeholder in the editor, nothing in the PDF.
- **Persistence:** header/footer already persist inside `canvasJson`; `presetId` persists too (additive, no migration needed).

## 7. Internationalization

New keys under `reports.designer.headerFooter.*`:
- `button` — toolbar button label
- `popoverTitle` — "Header & footer style"
- `styleBand`, `styleBandDesc`, `styleMinimal`, `styleMinimalDesc`, `styleAccent`, `styleAccentDesc`
- `none`, `noneDesc`
- `replaceTitle`, `replaceConfirm`, `replaceCancel`, `replaceOk`
- Footer prefixes: `generatedPrefix` ("Generated on "), reuse/add `pageNumberPrefix` if needed.

Pipeline: add to `apps/web/messages/en.json` → `pnpm i18n:sync` → translate the new keys in the 6 other locales (es perfect, fr/de/it/pt/ar functional), same approach used for the reports i18n work.

## 8. Testing

- **Unit — preset builders** (`header-footer-presets.test.ts`): for each of the 3 styles assert correct element types present (title/subtitle/logo/date/page-number), `primaryColor` applied to the styled elements, geometry within zone bounds, `presetId` set on both zones, and correct bindings (`currentDate`, `page-number` format).
- **Unit — reducer:** `APPLY_HEADER_FOOTER_PRESET` sets both zones + presetId; a manual zone edit clears `presetId`; `CLEAR_HEADER_FOOTER` empties zones; undo restores prior state.
- **Component** (`HeaderFooterPresetButton.test.tsx`): popover renders 3 styles + "Ninguno"; clicking a style dispatches apply; active style reflects `state.header?.presetId`; the confirm path triggers when a zone is dirty. Wrap renders in `<NextIntlClientProvider locale="en" messages={enMessages}>` (repo pattern).

## 9. Files touched (anticipated)

- **New:** `apps/web/src/components/reports/designer/presets/header-footer-presets.ts` (+ test)
- **New:** `apps/web/src/components/reports/designer/toolbar/HeaderFooterPresetButton.tsx` (+ test)
- **Edit:** `packages/shared/src/types/reports.ts` (+ schema file) — add `CanvasZone.presetId?`
- **Edit:** `apps/web/src/hooks/useReportCanvas.ts` — new actions + presetId invalidation
- **Edit:** `apps/web/src/components/reports/designer/toolbar/DesignerToolbar.tsx` — mount the button
- **Edit:** `apps/web/messages/en.json` (+ `i18n:sync` + 6 locale translations)
