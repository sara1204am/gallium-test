'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';

/**
 * InsightsScaffold — shared layout shell for every Insights report client.
 *
 * The report `page.tsx` provides a bounded flex column with a pinned page header;
 * this scaffold owns the boundary BELOW that header: a top bar (optional report
 * controls on the left + a Print/PDF button on the right) over a scroll/fill
 * region that holds the charts + tables. Only the region scrolls.
 *
 * `scroll` (default true):
 *   - true  → free-flow `ins-scroll` region: charts + tables scroll together.
 *   - false → `ins-fill` region (flex column, no overflow) for a single
 *             height-filling table that owns its own scroll via the `.ins-table`
 *             helper (sticky header + pinned paginator, mirrors `.val-dt`).
 *
 * Print (single owner for the whole module): the `@media print` block hides all
 * app + report chrome (top bar, breadcrumb, sidebar, FABs) and flattens the
 * fixed-height/overflow:hidden app-shell ancestors to plain block flow so the
 * report is never clipped and paginates. Pages tag their breadcrumb `.ins-crumb`
 * and their body div `.ins-page-body` for this. The Print button calls
 * `window.print()`.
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
  const t = useTranslations('insights.common');
  return (
    <div className="ins-scaffold">
      <div className="ins-controls no-print">
        <div className="ins-controls-left">{controls}</div>
        <Button
          className="ins-print-btn"
          label={t('print')}
          icon="pi pi-print"
          size="small"
          outlined
          onClick={() => window.print()}
        />
      </div>
      <div className={scroll ? 'ins-scroll' : 'ins-fill'}>{children}</div>
      {/* Co-located styles (one scaffold per page) — mirrors the .val-dt /
          .lib-dt self-contained-style convention used elsewhere. */}
      <style>{INS_SCAFFOLD_CSS}</style>
    </div>
  );
}

const INS_SCAFFOLD_CSS = `
.ins-scaffold { flex: 1; min-height: 0; display: flex; flex-direction: column; }
/* Top bar: report controls (left) + Print button (right) + bottom hairline. */
.ins-controls { flex-shrink: 0; display: flex; align-items: center; gap: 12px;
                padding-bottom: 12px; margin-bottom: 16px;
                border-bottom: 1px solid var(--color-border); background: var(--color-surface, #fff); }
.ins-controls-left { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.ins-print-btn { flex-shrink: 0; }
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

/* ── Print: shared by every Insights report ──────────────────────────────────
   1) Hide all app + report chrome. The report title header is inline-styled
      (no class) and survives; header[class] is the app topbar. The breadcrumb
      (.ins-crumb) and the top bar (.no-print) are hidden. */
@media print {
  .no-print, .ins-controls, .ins-crumb,
  nav, aside, header[class],
  [class*="sidebar"], [class*="topbar"], [class*="nav-"],
  [class*="fab"], [class~="fixed"],
  .p-sidebar, .p-menubar, .p-paginator {
    display: none !important;
  }
  /* 2) Flatten the report's whole ancestor chain (app shell h-screen /
        overflow:hidden columns + the page body + the scaffold) to plain
        auto-height block flow so nothing clips the printout and it paginates. */
  html, body, main,
  [class*="h-screen"], [class*="overflow-hidden"], [class*="overflow-y-auto"],
  .ins-page-body, .ins-scaffold, .ins-scroll, .ins-fill {
    display: block !important;
    width: auto !important;
    height: auto !important;
    min-height: 0 !important;
    max-height: none !important;
    overflow: visible !important;
    position: static !important;
    flex: none !important;
    transform: none !important;
  }
  /* 3) Tables: print every (in-DOM) row and avoid splitting rows across pages. */
  .ins-table .p-datatable-wrapper { overflow: visible !important; height: auto !important; }
  .ins-scaffold .p-datatable-tbody > tr, .print-section { break-inside: avoid; }
}
`;
