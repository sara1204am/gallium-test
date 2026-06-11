# AGENTS.md — apps/web/src/components/portal

Portal-specific component library. All components here are scoped to the Beneficiary Portal v2 and use portal CSS custom properties exclusively (no `--g-*` staff tokens, no PrimeReact).

## Top-level components

| Component | Purpose |
|---|---|
| `PortalRoot` | Mounts `.portal-root` + `data-portal-mode` wrapper; hosts `PortalThemeProvider` + `ToastProvider`. Every portal page tree lives inside this. |
| `PortalThemeProvider` | Manages light/dark/system preference. Exports `usePortalTheme()` and `PORTAL_MODE_INIT` (blocking inline script for FOUC prevention). |
| `PortalShell` | Authenticated app layout: sticky 64px header (brand, desktop nav, NotificationBell, UserMenu) + hamburger Drawer on mobile + `<AssistantFab>`. Used by `(portal)/portal/layout.tsx` for all app routes. |
| `PortalAuthLayout` | Two auth layout variants — see below. Used by login, signup, forgot-password pages. |
| `AssistantFab` | Fixed bottom-right FAB that toggles `AssistantPanel`. Suppressed on `/portal/onboarding`. |
| `AssistantPanel` | Slide-in AI chat panel. Read-only; hits `POST /api/portal/assistant/chat`. Shows suggestion chips, typing indicator, per-message thumbs feedback. |

## PortalShell vs PortalAuthLayout

Use **`PortalShell`** for authenticated app routes — it provides the header nav and the FAB.

Use **`PortalAuthLayout`** for unauthenticated auth screens. It exports two variants:
- `SplitCardLayout` — left brand-aside panel + right form column. The brand-aside is configurable via `asideProps` (gradient colors, image URLs, overlay text, logo URL). When `asideProps` is undefined the aside is hidden (single-column mode). Used by login, signup, signup-invited.
- `CenteredCardLayout` — single centered card with an icon tile. Use for simpler status screens: check-email, verify-email, forgot-password, reset-password.

The outer `(portal)/layout.tsx` always wraps both in `PortalRoot` so the `.portal-root` CSS scope is active regardless of which layout is used.

## Portal UI kit — `ui/`

Thin styled primitives built on portal CSS vars. Never wrap PrimeReact inside these.

| Component | Description |
|---|---|
| `Avatar` | Initials-based circular avatar with configurable size |
| `Badge` | Inline status/count badge (color variants via prop) |
| `Banner` | Full-width informational/warning/error banner strip |
| `Button` | Primary, secondary, ghost, danger variants; loading state |
| `Card` | Surface card with optional padding + hover shadow |
| `Checkbox` | Accessible checkbox with label |
| `ConfirmDialog` | Modal confirmation dialog (destructive actions) |
| `Drawer` | Slide-in panel from the right (title + close button) |
| `EmptyState` | Centered icon + heading + subtext for empty lists |
| `Field` | Form field wrapper: label + input + error message |
| `Icon` | Lucide icon wrapper; accepts `name: IconName` + `size` + `color` |
| `IconButton` | Icon-only button with tooltip / aria-label |
| `Input` | Styled text input (forwards ref, error state) |
| `Layout` | Page-level layout helpers (`PageContainer`, `Section`, `TwoColumn`) |
| `Menu` | `Dropdown` + `MenuItem` + `MenuSeparator` for context/user menus |
| `Modal` | Accessible modal dialog with focus trap |
| `PasswordInput` | Input with show/hide toggle |
| `Placeholder` | Animated skeleton block for loading states |
| `Progress` | Linear progress bar |
| `PwMeter` | Password strength meter (zxcvbn-powered) |
| `Segmented` | Segmented control (tab-like toggle) |
| `Select` | Styled native `<select>` |
| `Skeleton` | Skeleton shimmer wrapper |
| `Switch` | Toggle switch |
| `Tabs` | Accessible tab set |
| `Textarea` | Styled `<textarea>` |
| `Toast` | Toast notification system; exports `ToastProvider` + `useToast()` |
| `Typography` | Heading and body text primitives |
| `useFocusTrap` | Hook: traps keyboard focus inside a container (used by Modal + Drawer) |

## `.portal-root` CSS scope

All portal CSS custom properties are declared under `.portal-root` in `src/styles/portal.css`. They do **not** inherit from the staff `--g-*` token layer.

Available token groups:
- Colors: `--primary`, `--primary-soft`, `--danger`, `--danger-soft`, `--success`, `--warning`
- Foreground: `--fg-primary`, `--fg-secondary`, `--fg-tertiary`
- Backgrounds: `--bg-canvas`, `--bg-primary`, `--bg-subtle`, `--border`
- Layout: `--pad-page`, `--r-sm`, `--r-md`, `--r-lg`, `--r-xl`, `--r-full`
- Elevation: `--shadow-sm`, `--shadow-md`, `--shadow-lg`, `--shadow-xl`
- Z-index: `--z-header`, `--z-modal`, `--z-toast`

Dark mode: set `data-portal-mode="dark"` on `.portal-root` (managed by `PortalThemeProvider`). All tokens flip automatically. This is independent of the staff `data-mode` attribute.

## AssistantFab / AssistantPanel wiring

`PortalShell` renders `<AssistantFab />` at the bottom of its tree. `AssistantFab` reads `usePathname()` and returns `null` on `/portal/onboarding`.

When the FAB is clicked, it mounts `<AssistantPanel onClose={...} />`. The panel calls `useAssistant()` (at `src/hooks/portal/useAssistant.ts`) which posts to `POST /api/portal/assistant/chat` and `POST /api/portal/assistant/feedback`. The hook manages local message history and exposes `isRateLimited` when the server returns 429.

The panel is always read-only. Tool-calling inside the assistant service is scoped to the JWT `beneficiaryId` — cross-tenant data access is not possible.
