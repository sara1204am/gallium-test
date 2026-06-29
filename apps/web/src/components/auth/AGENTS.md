# AGENTS.md — apps/web/src/components/auth

Shared component library for the four unauthenticated auth screens
(`/login`, `/signup`, `/forgot-password`, `/reset-password/[token]`). Ported 1:1
from the `auth-modules` prototype and themed by `src/styles/auth.css`.

## Layout

- `AuthShell.tsx` — the frame (4 layouts: split-right/left, fullbg-modal,
  solid-color-modal). RSC-safe; embeds client islands as children/props.
- `BrandPanel.tsx` / `BrandArt.tsx` / `BrandLockup.tsx` — side art + wordmark.
- Primitives (all `'use client'`): `AuthField`, `PasswordField`, `RememberMe`,
  `SubmitButton`, `PasskeyButton`, `OrDivider`, `StepIndicator`,
  `PasswordRequirementsChecklist`, `Banner`, `ProgressBar`, `VerifySkeleton`,
  `AuthSuccess`, `AuthAlreadyLoggedInBanner`.
- `Icon.tsx` — self-contained inline SVG set (renders even if PrimeIcons hasn't
  loaded — needed for visual-baseline determinism).
- `LoginConfigContext.tsx` — `LoginConfigProvider` / `useLoginConfig` carrying the
  admin sign-in visibility flags (`LoginFeatureFlags`: passkey / forgot / remember /
  beneficiary). Resolved server-side in `AuthScreen` and passed as serializable props
  (no per-form fetch).
- `index.ts` — barrel re-exporting every component, hook and type above.
- `useRateCountdown.ts` — rate-limit countdown hook (login 45s, others 60s).
- `pw-rules.ts` — password strength rules; **must mirror** the shared zod
  `passwordSchema` (`@ga10/shared`) — it reuses the very same constants/regexes.

## Conventions

- **Styling is `.auth-root`-scoped class names** (see `src/styles/auth.css`), NOT
  Tailwind/PrimeReact. The wrapper `.auth-root` is rendered by `AuthShell`.
- `AuthField`/`PasswordField` forward their ref to the `<input>` so they drop
  into React Hook Form via `{...register('field')}`.
- All user-visible strings come from `useTranslations('accessPages')` — never
  hardcode copy. Brand-panel marketing copy lives under `accessPages.brandPanel`.
- Dark mode is driven by the app's `[data-mode="dark"]` attribute (auth.css
  bridges the prototype's dark tokens onto it).
- The prototype **Director** is intentionally NOT ported (dev-only; must not ship).

## Used by

`src/app/_auth/AuthScreen.tsx` (server wrapper: resolves layout + branding from
system settings) and the four route `page.tsx` + `*-form.tsx` files.
