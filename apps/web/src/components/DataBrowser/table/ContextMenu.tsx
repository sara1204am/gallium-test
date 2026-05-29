'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, type RefObject, useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { Row, RowAction } from '../types';
import { cl } from '../styles';

// ─── Row actions menus (dot-button portal + right-click context menu) ──────────

interface ContextMenuProps<R extends Row> {
  rowActions?: RowAction<R>[];
  /** State of the per-row "⋮" dot menu. */
  openMenu: { id: string; x: number; y: number } | null;
  setOpenMenu: (v: { id: string; x: number; y: number } | null) => void;
  /** State of the right-click context menu. */
  contextMenu: { x: number; y: number; row: R } | null;
  setContextMenu: (v: { x: number; y: number; row: R } | null) => void;
  /** Used to resolve the row for the dot menu by id. */
  displayedRows: R[];
  virtualRows: R[];
  rowKey: keyof R;
  menuRef: RefObject<HTMLDivElement | null>;
  contextMenuRef: RefObject<HTMLDivElement | null>;
  refreshList: () => void;
  onShowAi: () => void;
}

/**
 * Accessible menu panel shared by the dot menu and the right-click context menu.
 * Provides role="menu"/menuitem, autofocus of the first item, ArrowUp/Down
 * navigation, Home/End, and Escape-to-close. Click-outside is handled by the
 * transparent backdrop rendered by each caller.
 */
function MenuPanel({
  panelRef,
  style,
  onClose,
  children,
}: {
  panelRef: RefObject<HTMLDivElement | null>;
  style: React.CSSProperties;
  onClose: () => void;
  children: ReactNode;
}) {
  const localRef = useRef<HTMLDivElement | null>(null);

  const setRef = useCallback(
    (node: HTMLDivElement | null) => {
      localRef.current = node;
      // Mirror into the caller-provided ref without reassigning a readonly current.
      (panelRef as { current: HTMLDivElement | null }).current = node;
    },
    [panelRef]
  );

  // Autofocus the first menu item on mount.
  useEffect(() => {
    const items = localRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])');
    items?.[0]?.focus();
  }, []);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    const items = Array.from(
      localRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? []
    );
    if (items.length === 0) return;
    const active = document.activeElement as HTMLButtonElement | null;
    const currentIndex = active ? items.indexOf(active) : -1;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
      items[next]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = currentIndex < 0 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length;
      items[prev]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  return (
    <div ref={setRef} role="menu" className={cl.contextMenu} style={style} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
}

export function ContextMenu<R extends Row>({
  rowActions,
  openMenu,
  setOpenMenu,
  contextMenu,
  setContextMenu,
  displayedRows,
  virtualRows,
  rowKey,
  menuRef,
  contextMenuRef,
  refreshList,
  onShowAi,
}: ContextMenuProps<R>) {
  const t = useTranslations('dataBrowser');

  const renderActions = (row: R, close: () => void, visible: RowAction<R>[]) => (
    <>
      {visible.map((a) => (
        <button
          key={a.label}
          type="button"
          role="menuitem"
          disabled={a.disabled?.(row)}
          onClick={() => {
            close();
            void Promise.resolve(a.onClick(row)).then(refreshList);
          }}
          className={a.danger ? cl.menuItemDanger : cl.menuItem}
        >
          {a.label}
        </button>
      ))}
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onShowAi();
          close();
        }}
        className={cl.menuItem}
        style={{ borderTop: '1px solid var(--color-border)', marginTop: 2, paddingTop: 6 }}
      >
        <span className="pi pi-sparkles" style={{ marginRight: 6, fontSize: 12, color: 'var(--color-primary)' }} />
        {t('explainWithAi')}
      </button>
    </>
  );

  return (
    <>
      {/* ── Row actions menu (Portal) ── */}
      {openMenu && rowActions && typeof document !== 'undefined' && createPortal(
        (() => {
          const row = displayedRows.find((r) => String(r[rowKey]) === openMenu.id)
            || virtualRows.find((r) => String(r[rowKey]) === openMenu.id);
          if (!row) return null;
          const visible = rowActions.filter((a) => !a.hidden?.(row));
          if (visible.length === 0) return null;
          const close = () => setOpenMenu(null);
          return (
            <>
              <div
                style={{ position: 'fixed', inset: 0, zIndex: 9997 }}
                onClick={(e) => { e.stopPropagation(); close(); }}
                onContextMenu={(e) => { e.preventDefault(); close(); }}
              />
              <MenuPanel
                panelRef={menuRef}
                onClose={close}
                style={{ left: Math.max(0, openMenu.x), top: openMenu.y, zIndex: 9998, position: 'fixed' }}
              >
                {renderActions(row, close, visible)}
              </MenuPanel>
            </>
          );
        })(),
        document.body
      )}

      {/* ── Right-click context menu ── */}
      {contextMenu && rowActions && typeof document !== 'undefined' && createPortal(
        (() => {
          const visible = rowActions.filter((a) => !a.hidden?.(contextMenu.row));
          if (visible.length === 0) return null;
          const close = () => setContextMenu(null);
          return (
            <>
              <div
                style={{ position: 'fixed', inset: 0, zIndex: 9997 }}
                onClick={(e) => { e.stopPropagation(); close(); }}
                onContextMenu={(e) => { e.preventDefault(); close(); }}
              />
              <MenuPanel
                panelRef={contextMenuRef}
                onClose={close}
                style={{ left: contextMenu.x, top: contextMenu.y, zIndex: 9998, position: 'fixed' }}
              >
                {renderActions(contextMenu.row, close, visible)}
              </MenuPanel>
            </>
          );
        })(),
        document.body
      )}
    </>
  );
}
