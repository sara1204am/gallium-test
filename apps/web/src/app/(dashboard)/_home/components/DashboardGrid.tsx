'use client';

// Dashboard Builder — grid (port of the prototype `DashboardGrid`).
//
// Renders the dashboard's ordered layout as a `.grid` CSS-grid (`--cols` from
// the dashboard config, clamped to 1 on mobile). Each widget gets a
// `span-${spanFor(size,cols)}` class via `WidgetFrame`. Widget mutations
// (duplicate / resize / delete) produce a new layout array passed up through
// `onWidgetChange` so the orchestrator owns persistence/autosave.
//
// Drag reorder (dnd-kit `@dnd-kit/sortable`, rect-sortable strategy) is enabled
// ONLY in edit mode AND not mobile. The drag handle is the `.widget__grip`; a
// `PointerSensor` with a 4px activation distance keeps clicks (kebab menu /
// drill) working. On drag end the layout array is reordered and emitted via
// `onWidgetChange(reordered, t('toasts.layoutUpdated'))`. In view/mobile the
// grid renders the plain static structure (no sensors/sortable). Empty layout →
// the empty-dashboard panel (+ an Add CTA in edit mode).

import type { CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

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

/** Per-widget callbacks shared between the static + sortable renderers. */
interface WidgetCallbacks {
  onConfigure: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onResize: (size: WidgetSize) => void;
}

/** Build the mutation callbacks for the widget at index `i`. */
function widgetCallbacks(
  widget: WidgetInstance,
  i: number,
  layout: DashboardLayout,
  onConfigure: DashboardGridProps['onConfigure'],
  onWidgetChange: DashboardGridProps['onWidgetChange'],
): WidgetCallbacks {
  return {
    onConfigure: () => onConfigure(widget, 'config'),
    onDelete: () => onConfigure(widget, 'delete'),
    onDuplicate: () => {
      const next = layout.slice();
      next.splice(i + 1, 0, { ...widget, id: uid() });
      onWidgetChange(next, 'Duplicated');
    },
    onResize: (size: WidgetSize) => {
      const next = layout.slice();
      next[i] = { ...widget, size };
      onWidgetChange(next, 'Resized');
    },
  };
}

/** Sortable wrapper — wires `useSortable` to a `WidgetFrame` (edit + desktop). */
function SortableWidgetFrame({
  widget,
  dataState,
  cols,
  density,
  callbacks,
  onToast,
}: {
  widget: WidgetInstance;
  dataState?: WidgetDataState;
  cols: number;
  density: DashboardDTO['config']['density'];
  callbacks: WidgetCallbacks;
  onToast?: DashboardGridProps['onToast'];
}): React.JSX.Element {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } =
    useSortable({ id: widget.id });

  return (
    <WidgetFrame
      widget={widget}
      view={false}
      dataState={dataState}
      cols={cols}
      density={density}
      sortableRef={setNodeRef}
      sortableStyle={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      dragHandleProps={{ ...attributes, ...listeners }}
      isDragging={isDragging}
      isOver={isOver && !isDragging}
      onConfigure={callbacks.onConfigure}
      onDuplicate={callbacks.onDuplicate}
      onDelete={callbacks.onDelete}
      onResize={callbacks.onResize}
      onToast={onToast}
    />
  );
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

  // Drag reorder only in edit mode on desktop.
  const canDrag = !view && !mobile;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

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

  function handleDragEnd(event: DragEndEvent): void {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = layout.findIndex((w) => w.id === active.id);
    const to = layout.findIndex((w) => w.id === over.id);
    if (from === -1 || to === -1) return;
    onWidgetChange(arrayMove(layout, from, to), t('toasts.layoutUpdated'));
  }

  // ─── Static (view / mobile) ────────────────────────────────────────────────
  if (!canDrag) {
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
            {...widgetCallbacks(widget, i, layout, onConfigure, onWidgetChange)}
            onToast={onToast}
          />
        ))}
      </div>
    );
  }

  // ─── Sortable (edit + desktop) ─────────────────────────────────────────────
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={layout.map((w) => w.id)} strategy={rectSortingStrategy}>
        <div className="grid" style={gridStyle}>
          {layout.map((widget, i) => (
            <SortableWidgetFrame
              key={widget.id}
              widget={widget}
              dataState={dataState}
              cols={cols}
              density={dashboard.config.density}
              callbacks={widgetCallbacks(widget, i, layout, onConfigure, onWidgetChange)}
              onToast={onToast}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}
