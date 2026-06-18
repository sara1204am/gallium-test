// Backward-compatible re-export. The navigation list now has a single source of
// truth at `src/lib/nav.ts` (client-safe), shared with the server-side AI
// navigation tool. See that file. Prefer importing from `@/lib/nav` directly.

export { NAV_ITEMS as NAVIGATION_ITEMS, type NavItem as NavigationItem } from '@/lib/nav';
