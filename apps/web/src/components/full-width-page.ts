import type { CSSProperties } from 'react';

/**
 * Page wrapper that fills the dashboard content area edge-to-edge, matching the
 * Catalogs workbench gutter (20px). Replaces the old centered page style
 * `{ maxWidth, margin: '0 auto', padding: '24px 24px 64px' }` used by list /
 * table / dashboard pages so they use the full available width.
 */
export const fullWidthPage: CSSProperties = { padding: '24px 20px 64px' };
