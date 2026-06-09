'use client';

// Dashboard Builder — widget card (port of the prototype `WidgetFrame`).
//
// Card chrome: `.widget__head` (drag grip [non-functional until Wave 5 dnd],
// tone-tinted `.widget__icon`, title, AI tag, kebab Menu) + `.widget__body`
// that resolves data via `useWidgetData` and renders Loading / Empty / Error /
// Data through the widget registry. In view mode the grip + menu hide, KPI/list
// rows become clickable, and a click drills down (router push or `onDrill`).
//
// The kebab uses PrimeReact `Menu` (Configure / Duplicate / Size selector /
// Delete). The menu renders in a body portal, so it carries the `dashb-menu`
// hook class for the module CSS to reach it.

import { type CSSProperties, type HTMLAttributes, type Ref, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Menu } from 'primereact/menu';
import type { MenuItem } from 'primereact/menuitem';
import { SelectButton } from 'primereact/selectbutton';

import {
  CATALOG_BY_TYPE,
  spanFor,
  type AiWidgetSpec,
  type DashboardDensity,
  type WidgetInstance,
  type WidgetSize,
  type WidgetType,
} from '@ga10/shared';

import { useWidgetData, type WidgetDataState } from '../hooks/useWidgetData';
import { EmptyState, ErrorState, LoadingSkeleton } from './widgets/WidgetStates';
import {
  customKindFromSpec,
  registryEntry,
  type WidgetPayload,
} from './widgets/widget-registry';
import { toneStyle } from './widgets/widget-shared';

const SIZE_OPTS: WidgetSize[] = ['S', 'M', 'L', 'FULL'];

/** Severity for the toast a drill-down emits (matches the prototype tone arg). */
export type WidgetToastTone = 'info' | 'success' | 'error';

export interface WidgetFrameProps {
  widget: WidgetInstance;
  /** View (true) vs Edit (false) mode. */
  view: boolean;
  /** Forced data-state preview (Edit-mode dev tooling). */
  dataState?: WidgetDataState;
  /** Dashboard column count (drives span clamp). */
  cols: number;
  /** Grid density (drives card padding via the grid; passed for completeness). */
  density: DashboardDensity;
  onConfigure: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onResize: (size: WidgetSize) => void;
  /** Optional drill handler; when omitted, view-mode KPI/list clicks router.push the drill route. */
  onDrill?: (route: string) => void;
  /** Toast emitter (title, message, tone). */
  onToast?: (title: string, message: string, tone: WidgetToastTone) => void;
  // ─── dnd-kit (edit + desktop only) ──────────────────────────────────────────
  /** `useSortable` node ref applied to the card root. */
  sortableRef?: Ref<HTMLDivElement>;
  /** Transform/transition style from `useSortable` (CSS.Transform). */
  sortableStyle?: CSSProperties;
  /** Drag-handle props (attributes + listeners) spread onto the `.widget__grip`. */
  dragHandleProps?: HTMLAttributes<HTMLElement>;
  /** This card is the one being dragged. */
  isDragging?: boolean;
  /** This card is the current drop target. */
  isOver?: boolean;
}

/** Resolve display meta (name/icon/tone) for catalog and custom widgets. */
function frameMeta(widget: WidgetInstance): {
  name: string;
  icon: string;
  tone: string;
  isCustom: boolean;
} {
  const isCustom = widget.type === 'custom';
  if (isCustom) {
    const spec = (widget.config as { spec?: AiWidgetSpec }).spec;
    return {
      name: spec?.title ?? 'Custom widget',
      icon: spec?.icon ?? 'pi-bolt',
      tone: spec?.tone ?? 'blue',
      isCustom: true,
    };
  }
  const catalog = CATALOG_BY_TYPE[widget.type];
  return {
    name: catalog?.name ?? widget.type,
    icon: catalog?.icon ?? 'pi-th-large',
    tone: catalog?.tone ?? 'blue',
    isCustom: false,
  };
}

/** Loading-skeleton kind: catalog kind, or the custom spec's resolved kind. */
function loadingKind(widget: WidgetInstance): ReturnType<typeof customKindFromSpec> {
  if (widget.type === 'custom') {
    return customKindFromSpec((widget.config as { spec?: AiWidgetSpec }).spec);
  }
  return registryEntry(widget.type).kind;
}

/** Default drill route for a widget when the payload carries none. */
function fallbackDrill(type: WidgetType): string {
  const kind = CATALOG_BY_TYPE[type]?.kind;
  return `/${kind === 'feed' ? 'logs' : 'beneficiaries'}`;
}

export function WidgetFrame({
  widget,
  view,
  dataState,
  cols,
  onConfigure,
  onDuplicate,
  onDelete,
  onResize,
  onDrill,
  onToast,
  sortableRef,
  sortableStyle,
  dragHandleProps,
  isDragging = false,
  isOver = false,
}: WidgetFrameProps): React.JSX.Element {
  const t = useTranslations('dashboardPages.builder');
  const router = useRouter();
  const menu = useRef<Menu>(null);

  const { data, isLoading, isError, refetch } = useWidgetData(widget, dataState);
  const meta = frameMeta(widget);
  const span = spanFor(widget.size, cols);
  const entry = registryEntry(widget.type);

  // Resolved data-state for body selection.
  const state: 'data' | 'loading' | 'empty' | 'error' = isError
    ? 'error'
    : isLoading
      ? 'loading'
      : dataState === 'empty'
        ? 'empty'
        : 'data';

  const kpiDrill =
    (data as { drill?: string } | undefined)?.drill ?? fallbackDrill(widget.type);

  const onRetry = (): void => {
    onToast?.(t('toast.retryingTitle'), t('toast.retryingMsg'), 'info');
    refetch();
  };

  const handleCardClick = (): void => {
    if (!view || state !== 'data') return;
    if (onDrill) {
      onDrill(kpiDrill);
    } else if (kpiDrill) {
      router.push(kpiDrill);
    }
  };

  const menuItems: MenuItem[] = [
    { label: t('menu.configure'), icon: 'pi pi-cog', command: onConfigure },
    { label: t('menu.duplicate'), icon: 'pi pi-copy', command: onDuplicate },
    { separator: true },
    {
      template: () => (
        <div className="menu-size" style={{ padding: '4px 8px 8px' }}>
          <div
            style={{
              fontSize: 11,
              color: 'var(--g-faint)',
              marginBottom: 6,
              fontWeight: 600,
            }}
          >
            {t('menu.size')}
          </div>
          <SelectButton
            value={widget.size}
            options={SIZE_OPTS}
            allowEmpty={false}
            className="selbtn-full"
            onChange={(e) => {
              if (e.value) onResize(e.value as WidgetSize);
            }}
          />
        </div>
      ),
    },
    { separator: true },
    { label: t('menu.delete'), icon: 'pi pi-trash', className: 'danger', command: onDelete },
  ];

  const cardStyle: CSSProperties | undefined =
    sortableStyle ?? (view && state === 'data' ? { cursor: 'pointer' } : undefined);

  return (
    <div
      ref={sortableRef}
      className={`widget span-${span}${view ? ' view' : ' edit'}${
        isDragging ? ' dragging' : ''
      }${isOver ? ' drop-target' : ''}`}
      data-screen-label={`widget:${widget.type}`}
      onClick={view && state === 'data' ? handleCardClick : undefined}
      style={cardStyle}
    >
      <div className="widget__head" onClick={(e) => e.stopPropagation()}>
        {!view && (
          <i
            className="pi pi-bars widget__grip"
            title={t('frame.dragToReorder')}
            {...dragHandleProps}
          />
        )}
        <div className="widget__icon" style={toneStyle(meta.tone)}>
          <i className={`pi ${meta.icon}`} />
        </div>
        <div className="widget__title">{widget.title || meta.name}</div>
        {!view && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {meta.isCustom && (
              <span className="ai-tag" title={t('frame.aiGenerated')}>
                <i className="pi pi-sparkles" />
                {t('frame.ai')}
              </span>
            )}
            <Button
              icon="pi pi-ellipsis-v"
              text
              rounded
              severity="secondary"
              className="widget__menu-btn"
              aria-label={t('frame.menu')}
              onClick={(e) => {
                e.stopPropagation();
                menu.current?.toggle(e);
              }}
            />
            <Menu
              popup
              ref={menu}
              className="widget-menu dashb-menu"
              style={{ width: 208 }}
              model={menuItems}
            />
          </div>
        )}
      </div>
      <div className="widget__body">
        {state === 'loading' ? (
          <LoadingSkeleton kind={loadingKind(widget)} />
        ) : state === 'error' ? (
          <ErrorState onRetry={onRetry} />
        ) : state === 'empty' ? (
          <EmptyState />
        ) : (
          entry.render({ widget, data: data as WidgetPayload | undefined, view })
        )}
      </div>
    </div>
  );
}
