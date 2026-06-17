'use client';

// Dashboard Builder — full-page initial loading skeleton.
//
// Replaces the small centered spinner shown while `dashboardsQuery.isLoading`.
// Mimics the loaded layout (page-head + tabs + widget grid) so the skeleton
// fills the available space and the transition to real content doesn't jump.
// Reuses the per-kind `LoadingSkeleton` bodies from WidgetStates and the shared
// `.grid` / `.widget` classes from dashboard.css.

import type { CSSProperties } from 'react';
import { Skeleton } from 'primereact/skeleton';

import type { WidgetKind } from '@ga10/shared';

import { LoadingSkeleton } from './widgets/WidgetStates';

/** Typed CSS custom property for the grid columns (mirrors DashboardGrid). */
interface GridStyle extends CSSProperties {
  '--cols'?: number;
}

interface MockCard {
  id: string;
  span: 1 | 2 | 3;
  kind: WidgetKind;
}

// Fixed placeholder layout: fills ~2 rows of a 3-column grid with a mix of
// KPI / chart / list shapes. Stable ids drive list keys (no array index).
const MOCK: MockCard[] = [
  { id: 'k1', span: 1, kind: 'kpi' },
  { id: 'k2', span: 1, kind: 'kpi' },
  { id: 'k3', span: 1, kind: 'kpi' },
  { id: 'c1', span: 2, kind: 'chart' },
  { id: 'l1', span: 1, kind: 'list' },
  { id: 'l2', span: 1, kind: 'list' },
  { id: 'c2', span: 2, kind: 'chart' },
];

export function DashboardSkeleton({ mobile }: { mobile?: boolean }): React.JSX.Element {
  const gridStyle: GridStyle = { '--cols': mobile ? 1 : 3 };

  return (
    <div className="dashb page" data-screen-label="Dashboard (loading)">
      {/* Page head */}
      <div className="page-head">
        <div style={{ flex: 1, minWidth: 0 }}>
          <Skeleton width="90px" height="12px" style={{ marginBottom: 10 }} />
          <Skeleton width="230px" height="28px" style={{ marginBottom: 8 }} />
          <Skeleton width="320px" height="13px" />
        </div>
        {!mobile && (
          <div className="page-head__actions">
            <Skeleton width="150px" height="34px" borderRadius="8px" />
            <Skeleton width="120px" height="34px" borderRadius="8px" />
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="dash-tabs">
        <Skeleton width="130px" height="38px" borderRadius="10px" />
        <Skeleton width="130px" height="38px" borderRadius="10px" />
        <Skeleton width="130px" height="38px" borderRadius="10px" />
        <Skeleton width="38px" height="38px" borderRadius="10px" />
      </div>

      {/* Widget grid */}
      <div className="grid" style={gridStyle}>
        {MOCK.map((card) => (
          <div key={card.id} className={`widget span-${mobile ? 1 : card.span}`}>
            <div className="widget__head">
              <Skeleton shape="circle" width="26px" height="26px" borderRadius="7px" />
              <Skeleton width="40%" height="12px" />
            </div>
            <div className="widget__body">
              <LoadingSkeleton kind={card.kind} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
