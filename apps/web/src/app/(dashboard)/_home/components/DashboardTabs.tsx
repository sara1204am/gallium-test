'use client';

// Dashboard Builder — horizontal tab strip.
//
// Faithful port of the prototype `DashboardTabs`/`DashTab`: a `.tab-strip` of
// `.dash-tab` cards (icon · name · Default tag · kebab menu) plus a trailing
// `.tab-add` button. Each tab carries a PrimeReact `Menu` (Rename / Edit name &
// icon / Duplicate / Delete) — Delete is disabled for the default dashboard.
// Double-clicking the name starts an inline rename (Enter commits, Esc cancels).
//
// NO drag reordering yet — Wave 5 wraps this static structure with dnd-kit. The
// tab cards render in a stable order so the dnd layer can attach without a
// structural rewrite.

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Menu } from 'primereact/menu';
import type { MenuItem } from 'primereact/menuitem';
import { Tag } from 'primereact/tag';
import type { DashboardDTO } from '@ga10/shared';

/** Tab-menu actions bubbled up to the orchestrator (Rename is handled inline). */
export type TabMenuAction = 'edit' | 'duplicate' | 'delete';

export interface DashboardTabsProps {
  dashboards: DashboardDTO[];
  activeId: string | undefined;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onMenu: (action: TabMenuAction, dashboard: DashboardDTO) => void;
  onRename: (id: string, name: string) => void;
}

export function DashboardTabs({
  dashboards,
  activeId,
  onSelect,
  onAdd,
  onMenu,
  onRename,
}: DashboardTabsProps): React.JSX.Element {
  const t = useTranslations('dashboardPages.builder');

  return (
    <div className="dash-tabs">
      <div className="tab-strip">
        {dashboards.map((d) => (
          <DashTab
            key={d.id}
            dashboard={d}
            active={d.id === activeId}
            onSelect={() => onSelect(d.id)}
            onMenu={onMenu}
            onRename={onRename}
          />
        ))}
        <Button
          icon="pi pi-plus"
          text
          className="tab-add"
          tooltip={t('tabs.createTooltip')}
          tooltipOptions={{ position: 'bottom' }}
          aria-label={t('tabs.createTooltip')}
          onClick={onAdd}
        />
      </div>
    </div>
  );
}

interface DashTabProps {
  dashboard: DashboardDTO;
  active: boolean;
  onSelect: () => void;
  onMenu: (action: TabMenuAction, dashboard: DashboardDTO) => void;
  onRename: (id: string, name: string) => void;
}

function DashTab({
  dashboard,
  active,
  onSelect,
  onMenu,
  onRename,
}: DashTabProps): React.JSX.Element {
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

  return (
    <div
      className={`dash-tab${active ? ' active' : ''}`}
      onClick={() => {
        if (!editing) onSelect();
      }}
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
            setEditing(true);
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
      <Button
        icon="pi pi-chevron-down"
        text
        rounded
        severity="secondary"
        className="dash-tab__menu-btn"
        aria-label={t('tabs.menu.label')}
        onClick={(e) => {
          e.stopPropagation();
          menu.current?.toggle(e);
        }}
      />
      <Menu popup ref={menu} className="dashb-menu" style={{ width: 200 }} model={menuItems} />
    </div>
  );
}
