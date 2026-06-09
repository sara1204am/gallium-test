'use client';

// Dashboard Builder — grid (port of the prototype `DashboardGrid`).
//
// Renders the dashboard's ordered layout as a `.grid` CSS-grid (`--cols` from
// the dashboard config, clamped to 1 on mobile). Each widget gets a
// `span-${spanFor(size,cols)}` class via `WidgetFrame`. Widget mutations
// (duplicate / resize / delete) produce a new layout array passed up through
// `onWidgetChange` so the orchestrator owns persistence/autosave. No drag-and-
// drop yet (Wave 5 wraps this static structure with dnd-kit). When the layout
// is empty, shows the empty-dashboard panel (+ an Add CTA in edit mode).

import type { CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';

import type {
  DashboardDTO,
  DashboardLayout,
  WidgetInstance,
  WidgetSize,
} from '@ga10/shared';

import type { WidgetDataState } from '../hooks/useWidgetData';
import { WidgetFrame, type WidgetToastTone } from './WidgetFrame';

/** Density → grid gap/pad tokens (mirrors the prototype `density()` helper). */
function densityTokens(density: DashboardDTO['config']['density']): {
  gap: string;
  pad: string;
} {
  return density === 'compact'
    ? { gap: '14px', pad: '13px' }
    : { gap: '20px', pad: '18px' };
}

/** Generate a stable instance id for duplicated widgets. */
function uid(): string {
  return `w_${Math.random().toString(36).slice(2, 9)}`;
}

/** Typed CSS custom properties for the grid. */
interface GridStyle extends CSSProperties {
  '--cols'?: number;
  '--g-gap'?: string;
  '--g-card-pad'?: string;
}

export interface DashboardGridProps {
  dashboard: DashboardDTO;
  /** View (true) vs Edit (false) mode. */
  view: boolean;
  /** Force single-column mobile layout. */
  mobile?: boolean;
  /** Forced data-state preview (Edit-mode dev tooling). */
  dataState?: WidgetDataState;
  /**
   * Open a per-widget modal (orchestrator-owned). `intent` distinguishes the
   * Configure flow from the Delete-confirm flow (mirrors the prototype's
   * `onConfigure("config"|"delete", w)`).
   */
  onConfigure: (widget: WidgetInstance, intent: 'config' | 'delete') => void;
  /** Open the add-widget catalog (empty-state CTA + orchestrator). */
  onAddWidget: () => void;
  /** Emit a new layout array after a widget mutation, with a change label. */
  onWidgetChange: (layout: DashboardLayout, label: string) => void;
  /** Toast emitter (title, message, tone). */
  onToast?: (title: string, message: string, tone: WidgetToastTone) => void;
}

export function DashboardGrid({
  dashboard,
  view,
  mobile = false,
  dataState,
  onConfigure,
  onAddWidget,
  onWidgetChange,
  onToast,
}: DashboardGridProps): React.JSX.Element {
  const t = useTranslations('dashboardPages.builder');
  const cols = mobile ? 1 : dashboard.config.columns;
  const layout = dashboard.layout;
  const tokens = densityTokens(dashboard.config.density);

  if (!layout.length) {
    return (
      <div className="empty-dash">
        <i className="pi pi-th-large" />
        <h3>{t('grid.emptyTitle')}</h3>
        <p>{view ? t('grid.emptyViewSub') : t('grid.emptyEditSub')}</p>
        {!view && (
          <Button
            label={t('grid.addFirstWidget')}
            icon="pi pi-plus"
            style={{ margin: '0 auto' }}
            onClick={onAddWidget}
          />
        )}
      </div>
    );
  }

  const gridStyle: GridStyle = {
    '--cols': cols,
    '--g-gap': tokens.gap,
    '--g-card-pad': tokens.pad,
  };

  return (
    <div className="grid" style={gridStyle}>
      {layout.map((widget, i) => (
        <WidgetFrame
          key={widget.id}
          widget={widget}
          view={view}
          dataState={dataState}
          cols={cols}
          density={dashboard.config.density}
          onConfigure={() => onConfigure(widget, 'config')}
          onDuplicate={() => {
            const next = layout.slice();
            next.splice(i + 1, 0, { ...widget, id: uid() });
            onWidgetChange(next, 'Duplicated');
          }}
          onDelete={() => onConfigure(widget, 'delete')}
          onResize={(size: WidgetSize) => {
            const next = layout.slice();
            next[i] = { ...widget, size };
            onWidgetChange(next, 'Resized');
          }}
          onToast={onToast}
        />
      ))}
    </div>
  );
}
