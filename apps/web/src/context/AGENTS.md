# AGENTS.md — apps/web/src/context

React context providers — app-wide client state that does not belong in a server store.

## Layout

- `AICapabilityContext.tsx` — exposes which AI capabilities are enabled; feeds
  `useAICapability` and the `AIGate` component.
- `ToastContext.tsx` — global toast / notification surface. The only sanctioned
  way to show toast notifications in the app. The `useToast()` hook exposes
  `success`, `error`, `info`, `warn`, and `undo` methods. The `ToastProvider`
  mounts a single PrimeReact `<Toast>` at `position="top-right"` and is included
  in `apps/web/src/components/Providers.tsx`.
- `UxSettingsContext.tsx` — app-wide UX runtime defaults from `system_setting`
  (`disableExternalAvatars`, `pageSizeDefault`, `pageSizeMax`), injected at the
  root via `Providers`. `useUxSettings()` accessor; values are DEFAULTS — a
  component passing its own value (or a per-user saved preference) prevails.

## Toast contract (D3 / D7, refactor-toast-modal.md)

- Position: `top-right`.
- Lives: `success` 3500 ms, `info` 3500 ms, `warn` 5000 ms, `error` 6000 ms,
  `undo` 6000 ms.
- Skin: `apps/web/src/styles/toast-skin.css` — severity-coloured left border,
  surface-raised background, PrimeIcons per severity.
- Module-level local `<Toast>` instances are forbidden (D4). Use `useToast()`.
- The Translation Manager has a thin adapter (`useTranslationsToast.ts`) that
  preserves its `ref.current?.show({severity, summary, detail})` API but
  delegates to `useToast()` internally — no local `<Toast>` mount.

## Conventions

- Each provider is a `'use client'` component. Mount it in `app/layout.tsx` or a shared
  `Providers` component — not ad hoc inside a feature.
- Keep the context value stable: memoize it, or split state and dispatch, to avoid
  re-render storms across consumers.
- Context is for cross-cutting **UI** state only. Server data belongs in TanStack Query;
  feature-local state stays in the feature.
- A new provider must be added to the provider tree and given a typed `use*` accessor hook.

## Read first

- `.claude/rules/react-patterns.md`
