---
name: zustand
description: Zustand v5 global client-state for React/Next.js 15. Use when designing or refactoring global UI state (modals, sidebars, tabs, wizard step, filter UI, theme, feature flags, optimistic UI cache). Covers slice pattern, persist middleware, devtools, selectors, shallow equality, and useSyncExternalStore semantics in React 19.
license: MIT
metadata:
  author: pmndrs
  version: "5.0"
---

# Zustand v5

Smallest viable client-state store. The project uses `zustand@5` for global UI state. Replaces prop drilling without the ceremony of Redux.

## When to Use

- Global UI state (sidebar open, theme, locale override, current wizard step, modal stack).
- Cross-component client cache that survives route changes but **not** server restarts.
- Feature flags toggled client-side.
- Optimistic mutations where you want a `useState`-like API but shared.

**When NOT to use:** server state (use TanStack Query), purely local state (`useState`), URL state (use searchParams).

## Slice Pattern (the canonical shape)

```ts
// apps/web/src/stores/ui-slice.ts
import type { StateCreator } from 'zustand'

export interface UiSlice {
  sidebarOpen: boolean
  toggleSidebar: () => void
  // ...only UI stuff
}

export const createUiSlice: StateCreator<Store, [], [], UiSlice> = (set) => ({
  sidebarOpen: false,
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
})
```

Compose in the root store:

```ts
// apps/web/src/stores/index.ts
import { create } from 'zustand'
import { devtools, persist } from 'zustand/middleware'
import { createUiSlice, type UiSlice } from './ui-slice'

export type Store = UiSlice

export const useStore = create<Store>()(
  devtools(
    persist(
      (...a) => ({ ...createUiSlice(...a) }),
      { name: 'ga10-ui' },
    ),
    { name: 'ga10' },
  ),
)
```

## Selectors — the rule

**Always** select the smallest possible slice. Subscriptions are reference-based:

```tsx
// ❌ re-renders on ANY store change
const state = useStore()

// ✅ stable reference, re-renders only when slice changes
const sidebarOpen = useStore((s) => s.sidebarOpen)
const toggleSidebar = useStore((s) => s.toggleSidebar) // actions are stable
```

For object selectors, use `useShallow`:

```tsx
import { useShallow } from 'zustand/shallow'

const { sidebarOpen, theme } = useStore(useShallow((s) => ({ sidebarOpen: s.sidebarOpen, theme: s.theme })))
```

## Persist Middleware — care needed

- Don't persist large blobs (saves to localStorage / IndexedDB).
- Use `partialize` to control what persists.
- Add `version` + `migrate` from day 1.

```ts
persist(
  ...,
  {
    name: 'ga10-ui',
    version: 1,
    partialize: (s) => ({ sidebarOpen: s.sidebarOpen, theme: s.theme }),
    migrate: (persisted, version) => { /* ... */ },
  },
)
```

## SSR Caveat (Next.js 15)

Zustand stores are **per-process**, not per-request. On the server, importing a store module shares the instance across all requests → leaks data across users.

Pattern for SSR-safe store:

```ts
// Create the store ONCE per browser via a Provider; never import the store from RSC.
export const createStore = () => create<Store>()(devtools(persist(...)))
```

For RSC + per-request state, prefer React `cache()` or pass via props.

## Anti-Patterns

1. Selecting the whole store — destroys re-render optimizations.
2. Mutating state outside `set()` — bypasses subscribers.
3. Putting **server data** in zustand (use TanStack Query).
4. Persisting functions / class instances — JSON-serializable only.

## Reference

- https://zustand.docs.pmnd.rs
- https://tkdodo.eu/blog/working-with-zustand
- Project slice convention: `apps/web/src/stores/`
