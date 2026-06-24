'use client';

import type { ReactNode } from 'react';

/**
 * InsightsScaffold — shared layout shell for every Insights report client.
 *
 * The report `page.tsx` already provides a bounded flex column with a pinned
 * page header; this scaffold owns the boundary BELOW that header so a report's
 * controls bar (indicator Dropdown, month Calendar + Print, future filters) can
 * stay docked while ONLY the content beneath it scrolls — instead of the whole
 * page `body` scrolling as one block.
 *
 * Layout:
 *   <div ins-scaffold>            flex:1 / min-h:0 / column — fills page `body`
 *     [<div ins-controls/>]       docked top region — flex-shrink:0, hairline
 *     <div ins-scroll|ins-fill/>  the part that scrolls
 *
 * `scroll` (default true):
 *   - true  → free-flow `ins-scroll` region: charts + tables scroll together.
 *   - false → `ins-fill` region (flex column, no overflow) for a single
 *             height-filling table that owns its own scroll via the `.ins-table`
 *             helper (sticky header + pinned paginator, mirrors `.val-dt`).
 *
 * Print: controls are hidden and the scroll region expands so printable content
 * (monthly-stats) is never clipped to one screen — see the `@media print` block.
 */
export function InsightsScaffold({
  controls,
  scroll = true,
  children,
}: {
  controls?: ReactNode;
  scroll?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="ins-scaffold">
      {controls != null && <div className="ins-controls">{controls}</div>}
      <div className={scroll ? 'ins-scroll' : 'ins-fill'}>{children}</div>
      {/* Co-located styles (one scaffold per page) — mirrors the `.val-dt` /
          `.lib-dt` self-contained-table convention used elsewhere. */}
      <style>{INS_SCAFFOLD_CSS}</style>
    </div>
  );
}

const INS_SCAFFOLD_CSS = `
.ins-scaffold { flex: 1; min-height: 0; display: flex; flex-direction: column; }
/* Docked controls: opaque bg + bottom hairline so content scrolls cleanly under. */
.ins-controls { flex-shrink: 0; padding-bottom: 12px; margin-bottom: 16px;
                border-bottom: 1px solid var(--color-border); background: var(--color-surface, #fff); }
/* Free-flow scroll region (charts + tables scroll together). */
.ins-scroll { flex: 1; min-height: 0; overflow: auto; padding-bottom: 24px; }
/* Fill region for a single height-filling table (the table owns its own scroll). */
.ins-fill { flex: 1; min-height: 0; display: flex; flex-direction: column; }

/* PrimeReact charts: make .p-chart fill its (height-bound) wrapper. With
   maintainAspectRatio:false the canvas otherwise collapses to chart.js's 150px
   default, leaving a large gap before the table below. */
.ins-scaffold .p-chart { height: 100%; }

/* Sticky-header / pinned-paginator table — mirrors .val-dt in validations-client. */
.ins-table { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.ins-table .p-datatable { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.ins-table .p-datatable-wrapper { flex: 1; min-height: 0; overflow: auto; }
.ins-table .p-datatable-thead > tr > th { background: var(--color-surface, #fff); }
.ins-table .p-paginator { flex-shrink: 0; border-top: 1px solid var(--color-border); }

/* Print-safety (monthly-stats): never clip printable content to one screen. */
@media print {
  .ins-scaffold, .ins-scroll, .ins-fill { overflow: visible !important; height: auto !important;
                                           min-height: 0 !important; display: block !important; }
  .ins-controls { display: none !important; }
}
`;
