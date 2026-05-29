'use client';

import { useTranslations } from 'next-intl';
import type { RefObject } from 'react';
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
          return (
            <>
              <div
                style={{ position: 'fixed', inset: 0, zIndex: 9997 }}
                onClick={(e) => { e.stopPropagation(); setOpenMenu(null); }}
                onContextMenu={(e) => { e.preventDefault(); setOpenMenu(null); }}
              />
              <div
                ref={menuRef}
                className={cl.contextMenu}
                style={{ left: Math.max(0, openMenu.x), top: openMenu.y, zIndex: 9998, position: 'fixed' }}
              >
                {visible.map((a) => (
                  <button
                    key={a.label}
                    type="button"
                    disabled={a.disabled?.(row)}
                    onClick={() => {
                      setOpenMenu(null);
                      void Promise.resolve(a.onClick(row)).then(refreshList);
                    }}
                    className={a.danger ? cl.menuItemDanger : cl.menuItem}
                  >
                    {a.label}
                  </button>
                ))}
                <button type="button" onClick={() => { onShowAi(); setOpenMenu(null); }} className={cl.menuItem} style={{ borderTop: '1px solid var(--color-border)', marginTop: 2, paddingTop: 6 }}>
                  <span className="pi pi-sparkles" style={{ marginRight: 6, fontSize: 12, color: 'var(--color-primary)' }} />{t('explainWithAi')}
                </button>
              </div>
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
          return (
            <>
              <div
                style={{ position: 'fixed', inset: 0, zIndex: 9997 }}
                onClick={(e) => { e.stopPropagation(); setContextMenu(null); }}
                onContextMenu={(e) => { e.preventDefault(); setContextMenu(null); }}
              />
              <div
                ref={contextMenuRef}
                role="menu"
                className={cl.contextMenu}
                style={{ left: contextMenu.x, top: contextMenu.y, zIndex: 9998, position: 'fixed' }}
              >
                {visible.map((a) => (
                  <button
                    key={a.label}
                    type="button"
                    role="menuitem"
                    disabled={a.disabled?.(contextMenu.row)}
                    onClick={() => {
                      setContextMenu(null);
                      void Promise.resolve(a.onClick(contextMenu.row)).then(refreshList);
                    }}
                    className={a.danger ? cl.menuItemDanger : cl.menuItem}
                  >
                    {a.label}
                  </button>
                ))}
                <button type="button" role="menuitem" onClick={() => { onShowAi(); setContextMenu(null); }} className={cl.menuItem} style={{ borderTop: '1px solid var(--color-border)', marginTop: 2, paddingTop: 6 }}>
                  <span className="pi pi-sparkles" style={{ marginRight: 6, fontSize: 12, color: 'var(--color-primary)' }} />{t('explainWithAi')}
                </button>
              </div>
            </>
          );
        })(),
        document.body
      )}
    </>
  );
}
