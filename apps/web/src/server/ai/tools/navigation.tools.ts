// Backward-compatible re-export. The navigation list now has a single source of
// truth at `src/lib/nav.ts` (client-safe), shared with the command palette.
// See that file. Prefer importing from `@/lib/nav` directly.

export { NAV_ITEMS as NAVIGATION_TOOLS, type NavItem as NavigationTool } from '@/lib/nav';
