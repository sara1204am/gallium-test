# AGENTS.md — apps/web/src/context

React context providers — app-wide client state that does not belong in a server store.

## Layout

- `AICapabilityContext.tsx` — exposes which AI capabilities are enabled; feeds
  `useAICapability` and the `AIGate` component.
- `ToastContext.tsx` — global toast / notification surface.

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
