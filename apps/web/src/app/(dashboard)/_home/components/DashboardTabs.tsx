'use client';

// Dashboard Builder — horizontal tab strip.
//
// Faithful port of the prototype `DashboardTabs`/`DashTab`: a `.tab-strip` of
// `.dash-tab` cards (icon · name · Default tag · kebab menu) plus a trailing
// `.tab-add` button. Each tab carries a PrimeReact `Menu` (Rename / Edit name &
// icon / Duplicate / Delete) — Delete is disabled for the default dashboard.
// Double-clicking the name starts an inline rename (Enter commits, Esc cancels).
//
// Drag reorder (dnd-kit `@dnd-kit/sortable`, horizontal strategy) is enabled on
// desktop only (disabled when `mobile`). The whole `.dash-tab` is the drag
// handle; a `PointerSensor` with a 4px activation distance keeps tab clicks
// (select) and the kebab/rename interactions working. The trailing `.tab-add`
// button is NOT sortable. On drag end the new id order is emitted via
// `onReorder`.

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Menu } from 'primereact/menu';
import type { MenuItem } from 'primereact/menuitem';
import { Tag } from 'primereact/tag';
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
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { DashboardDTO } from '@ga10/shared';

/** Tab-menu actions bubbled up to the orchestrator (Rename is handled inline). */
export type TabMenuAction = 'edit' | 'duplicate' | 'delete';

export interface DashboardTabsProps {
  dashboards: DashboardDTO[];
  activeId: string | undefined;
  /** Force view-only (disables drag reorder + inline rename + kebab). */
  mobile?: boolean;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onMenu: (action: TabMenuAction, dashboard: DashboardDTO) => void;
  onRename: (id: string, name: string) => void;
  /** Persist a new tab order (desktop drag reorder). */
  onReorder?: (orderedIds: string[]) => void;
}

export function DashboardTabs({
  dashboards,
  activeId,
  mobile = false,
  onSelect,
  onAdd,
  onMenu,
  onRename,
  onReorder,
}: DashboardTabsProps): React.JSX.Element {
  const t = useTranslations('dashboardPages.builder');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const canDrag = !mobile && Boolean(onReorder);

  function handleDragEnd(event: DragEndEvent): void {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = dashboards.findIndex((d) => d.id === active.id);
    const to = dashboards.findIndex((d) => d.id === over.id);
    if (from === -1 || to === -1) return;
    onReorder?.(arrayMove(dashboards.map((d) => d.id), from, to));
  }

  const addButton = (
    <Button
      icon="pi pi-plus"
      text
      className="tab-add"
      tooltip={t('tabs.createTooltip')}
      tooltipOptions={{ position: 'bottom' }}
      aria-label={t('tabs.createTooltip')}
      onClick={onAdd}
    />
  );

  // Static (mobile or no reorder handler): no dnd wrappers.
  if (!canDrag) {
    return (
      <div className="dash-tabs">
        <div className="tab-strip">
          {dashboards.map((d) => (
            <DashTab
              key={d.id}
              dashboard={d}
              active={d.id === activeId}
              mobile={mobile}
              onSelect={() => onSelect(d.id)}
              onMenu={onMenu}
              onRename={onRename}
            />
          ))}
          {addButton}
        </div>
      </div>
    );
  }

  return (
    <div className="dash-tabs">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext
          items={dashboards.map((d) => d.id)}
          strategy={horizontalListSortingStrategy}
        >
          <div className="tab-strip">
            {dashboards.map((d) => (
              <SortableDashTab
                key={d.id}
                dashboard={d}
                active={d.id === activeId}
                onSelect={() => onSelect(d.id)}
                onMenu={onMenu}
                onRename={onRename}
              />
            ))}
            {addButton}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}

interface DashTabProps {
  dashboard: DashboardDTO;
  active: boolean;
  mobile?: boolean;
  onSelect: () => void;
  onMenu: (action: TabMenuAction, dashboard: DashboardDTO) => void;
  onRename: (id: string, name: string) => void;
}

/** Sortable wrapper — wires `useSortable` to a `DashTab` (desktop only). */
function SortableDashTab({
  dashboard,
  active,
  onSelect,
  onMenu,
  onRename,
}: Omit<DashTabProps, 'mobile'>): React.JSX.Element {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } =
    useSortable({ id: dashboard.id });

  return (
    <DashTab
      dashboard={dashboard}
      active={active}
      onSelect={onSelect}
      onMenu={onMenu}
      onRename={onRename}
      sortableRef={setNodeRef}
      sortableStyle={{ transform: CSS.Transform.toString(transform), transition }}
      dragHandleProps={{ ...attributes, ...listeners }}
      isDragging={isDragging}
      isOver={isOver && !isDragging}
    />
  );
}

interface DashTabInnerProps extends DashTabProps {
  sortableRef?: React.Ref<HTMLDivElement>;
  sortableStyle?: React.CSSProperties;
  dragHandleProps?: React.HTMLAttributes<HTMLElement>;
  isDragging?: boolean;
  isOver?: boolean;
}

function DashTab({
  dashboard,
  active,
  mobile = false,
  onSelect,
  onMenu,
  onRename,
  sortableRef,
  sortableStyle,
  dragHandleProps,
  isDragging = false,
  isOver = false,
}: DashTabInnerProps): React.JSX.Element {
  const t = useTranslations('dashboardPages.builder');
  const menu = useRef<Menu>(null);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(dashboard.name);

  // Keep the draft in sync when the dashboard name changes upstream.
  useEffect(() => setValue(dashboard.name), [dashboard.name]);

  const commit = () => {
    setEditing(false);
    const next = value.trim();
    if (next && next !== dashboard.name) onRename(dashboard.id, next);
    else setValue(dashboard.name);
  };

  const cancel = () => {
    setEditing(false);
    setValue(dashboard.name);
  };

  const menuItems: MenuItem[] = [
    {
      label: t('tabs.menu.rename'),
      icon: 'pi pi-pencil',
      command: () => setEditing(true),
    },
    {
      label: t('tabs.menu.edit'),
      icon: 'pi pi-cog',
      command: () => onMenu('edit', dashboard),
    },
    {
      label: t('tabs.menu.duplicate'),
      icon: 'pi pi-copy',
      command: () => onMenu('duplicate', dashboard),
    },
    { separator: true },
    {
      label: t('tabs.menu.delete'),
      icon: 'pi pi-trash',
      className: 'danger',
      disabled: dashboard.isDefault,
      command: () => {
        if (!dashboard.isDefault) onMenu('delete', dashboard);
      },
    },
  ];

  // While inline-editing, suppress drag listeners so text selection works.
  const handleProps = editing ? {} : dragHandleProps;

  return (
    <div
      ref={sortableRef}
      className={`dash-tab${active ? ' active' : ''}${isDragging ? ' dragging' : ''}${
        isOver ? ' drop-target' : ''
      }`}
      style={sortableStyle}
      onClick={() => {
        if (!editing) onSelect();
      }}
      {...handleProps}
    >
      {dashboard.icon && <i className={`pi ${dashboard.icon}`} />}
      {editing ? (
        <InputText
          className="dash-tab__rename"
          value={value}
          autoFocus
          onChange={(e) => setValue(e.target.value)}
          onBlur={commit}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') cancel();
          }}
        />
      ) : (
        <span
          className="dash-tab__name"
          onDoubleClick={(e) => {
            e.stopPropagation();
            if (!mobile) setEditing(true);
          }}
        >
          {dashboard.name}
        </span>
      )}
      {dashboard.isDefault && (
        <Tag
          value={t('tabs.default')}
          rounded
          className="gtag gtag-blue"
          style={{ fontSize: 10, padding: '1px 6px' }}
        />
      )}
      {!mobile && (
        <>
          <Button
            icon="pi pi-chevron-down"
            text
            rounded
            severity="secondary"
            className="dash-tab__menu-btn"
            aria-label={t('tabs.menu.label')}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              menu.current?.toggle(e);
            }}
          />
          <Menu popup ref={menu} className="dashb-menu" style={{ width: 200 }} model={menuItems} />
        </>
      )}
    </div>
  );
}
