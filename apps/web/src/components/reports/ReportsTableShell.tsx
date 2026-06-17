'use client';

// Shared chrome for reports list tables so templates / subscriptions /
// broadcasting all render with the same PrimeReact DataTable look as the rest of
// the app (mirrors the library ResourceTable shell, but on the `--color-*`
// tokens). Wrap a <DataTable> in this; it provides the bordered card container,
// an opaque sticky header, and a consistent toolbar/header band.
import type { ReactNode } from 'react';

export function ReportsTableShell({ children }: { children: ReactNode }) {
  return (
    <div
      className="rpt-dt"
      style={{
        border: '1px solid var(--color-border)',
        borderRadius: 12,
        overflow: 'hidden',
        background: 'var(--color-surface)',
      }}
    >
      <style>{`
        .rpt-dt .p-datatable-thead > tr > th { background: var(--color-surface-2); }
        /* The app reskin hides .p-datatable-header inside @layer primereact.
           This unlayered rule wins (unlayered beats any @layer), re-showing it
           so the search + status-filter toolbar is visible. */
        .rpt-dt .p-datatable .p-datatable-header {
          display: block;
          background: var(--color-surface);
          border: none;
          border-bottom: 1px solid var(--color-border);
          padding: 10px 12px;
        }
        .rpt-dt .p-datatable .p-paginator { background: var(--color-surface); border: none; }
      `}</style>
      {children}
    </div>
  );
}
