'use client';
import React, { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { createPortal } from 'react-dom';
import type { CanvasElement } from '@ga10/shared';
import type { CanvasAction, GridConfig } from '@/hooks/useReportCanvas';
import './canvas-animations.css';

// ── Types ─────────────────────────────────────────────────────────────────────

export type ContextMenuContext = 'element' | 'multiselect' | 'empty';

export interface ContextMenuState {
  x: number;
  y: number;
  context: ContextMenuContext;
  /** The element that was right-clicked (element / multiselect contexts) */
  elementId?: string;
}

interface Props {
  state: ContextMenuState | null;
  onClose: () => void;
  pageId: string;
  selectedElements: CanvasElement[];
  clipboard: CanvasElement[] | null;
  dispatch: React.Dispatch<CanvasAction>;
  gridConfig: GridConfig;
  zoom: number;
  onZoomChange: (z: number) => void;
}

// ── Primitives ────────────────────────────────────────────────────────────────

function Divider() {
  return <div style={{ height: 1, background: 'var(--color-border)', margin: '3px 0' }} />;
}

function Item({
  icon, label, shortcut, danger, disabled, onClick,
}: {
  icon: string;
  label: string;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const [hovered, setHovered] = React.useState(false);

  const color = disabled
    ? 'var(--color-text-secondary)'
    : danger
      ? 'var(--color-danger, #ef4444)'
      : 'var(--color-text)';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        width: '100%',
        padding: '5px 10px',
        border: 'none',
        borderRadius: 4,
        background: hovered && !disabled ? (danger ? 'rgba(239,68,68,0.08)' : 'var(--color-surface-secondary, #f3f4f6)') : 'transparent',
        cursor: disabled ? 'not-allowed' : 'pointer',
        textAlign: 'left',
        color,
        opacity: disabled ? 0.45 : 1,
        transition: 'background 0.08s',
      }}
    >
      <i className={`pi ${icon}`} style={{ fontSize: 13, width: 16, flexShrink: 0 }} />
      <span style={{ flex: 1, fontSize: 12, whiteSpace: 'nowrap' }}>{label}</span>
      {shortcut && !disabled && (
        <span style={{ fontSize: 10, color: 'var(--color-text-secondary)', marginLeft: 12, whiteSpace: 'nowrap', fontFamily: 'monospace' }}>
          {shortcut}
        </span>
      )}
    </button>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export function CanvasContextMenu({
  state, onClose, pageId, selectedElements, clipboard, dispatch, gridConfig, zoom, onZoomChange,
}: Props) {
  const t = useTranslations('reports.designer.canvas');
  const menuRef = useRef<HTMLDivElement>(null);

  // Close on outside click or Escape
  useEffect(() => {
    if (!state) return;
    function onDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onClose();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [state, onClose]);

  // Smart position: adjust if menu would overflow viewport
  useEffect(() => {
    if (!state || !menuRef.current) return;
    const el = menuRef.current;
    const { width, height } = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (state.x + width > vw - 8)  el.style.left = `${state.x - width}px`;
    if (state.y + height > vh - 8) el.style.top  = `${state.y - height}px`;
  });

  if (!state) return null;

  const run = (fn: () => void) => { fn(); onClose(); };

  const sel = selectedElements;
  const selIds = sel.map(e => e.id);
  const single = sel.length === 1 ? sel[0] : null;
  const hasClipboard = (clipboard?.length ?? 0) > 0;
  const hasGroup = sel.some(e => Boolean(e.props['isGroup']));

  // ── Element context ────────────────────────────────────────────────────────
  function elementMenu() {
    if (!single) return null;
    return (
      <>
        <Item icon="pi-copy"        label={t('copy')}      shortcut="Ctrl+C" onClick={() => run(() => dispatch({ type: 'COPY_SELECTION' }))} />
        <Item icon="pi-cut"         label={t('cut')}       shortcut="Ctrl+X" onClick={() => run(() => { dispatch({ type: 'COPY_SELECTION' }); dispatch({ type: 'DELETE_ELEMENT', pageId, elementIds: [single.id] }); })} />
        <Item icon="pi-clone"       label={t('duplicate')} shortcut="Ctrl+D" onClick={() => run(() => dispatch({ type: 'DUPLICATE_ELEMENT', pageId, elementId: single.id }))} />
        <Divider />
        <Item icon="pi-angle-double-up"   label={t('bringToFront')} shortcut="Ctrl+Shift+]" onClick={() => run(() => dispatch({ type: 'CHANGE_Z_ORDER', pageId, elementId: single.id, direction: 'bring-to-front' }))} />
        <Item icon="pi-angle-up"          label={t('bringForward')} shortcut="Ctrl+]"       onClick={() => run(() => dispatch({ type: 'CHANGE_Z_ORDER', pageId, elementId: single.id, direction: 'bring-forward' }))} />
        <Item icon="pi-angle-down"        label={t('sendBackward')} shortcut="Ctrl+["       onClick={() => run(() => dispatch({ type: 'CHANGE_Z_ORDER', pageId, elementId: single.id, direction: 'send-backward' }))} />
        <Item icon="pi-angle-double-down" label={t('sendToBack')}   shortcut="Ctrl+Shift+[" onClick={() => run(() => dispatch({ type: 'CHANGE_Z_ORDER', pageId, elementId: single.id, direction: 'send-to-back' }))} />
        <Divider />
        <Item
          icon={single.locked ? 'pi-lock-open' : 'pi-lock'}
          label={single.locked ? t('unlock') : t('lock')}
          shortcut="Ctrl+L"
          onClick={() => run(() => dispatch({ type: single.locked ? 'UNLOCK_ELEMENT' : 'LOCK_ELEMENT', pageId, elementId: single.id }))}
        />
        <Item
          icon={single.visible ? 'pi-eye-slash' : 'pi-eye'}
          label={single.visible ? t('hide') : t('show')}
          onClick={() => run(() => dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: single.id, patch: { visible: !single.visible } }))}
        />
        <Divider />
        <Item icon="pi-trash" label={t('delete')} shortcut="Del" danger onClick={() => run(() => dispatch({ type: 'DELETE_ELEMENT', pageId, elementIds: [single.id] }))} />
      </>
    );
  }

  // ── Multi-select context ───────────────────────────────────────────────────
  function multiselectMenu() {
    return (
      <>
        <Item icon="pi-copy" label={t('copyN', { count: sel.length })}  shortcut="Ctrl+C" onClick={() => run(() => dispatch({ type: 'COPY_SELECTION' }))} />
        <Item icon="pi-cut"  label={t('cutN', { count: sel.length })}  shortcut="Ctrl+X" onClick={() => run(() => { dispatch({ type: 'COPY_SELECTION' }); dispatch({ type: 'DELETE_ELEMENT', pageId, elementIds: selIds }); })} />
        <Divider />
        <Item icon="pi-objects-column" label={t('group')}    shortcut="Ctrl+G"       onClick={() => run(() => dispatch({ type: 'GROUP_ELEMENTS', pageId, elementIds: selIds }))} />
        {hasGroup && (
          <Item icon="pi-table" label={t('ungroup')} shortcut="Ctrl+Shift+G" onClick={() => run(() => { for (const e of sel.filter(el => Boolean(el.props['isGroup']))) dispatch({ type: 'UNGROUP_ELEMENTS', pageId, groupId: e.id }); })} />
        )}
        <Divider />
        <div style={{ padding: '2px 10px 4px', fontSize: 10, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
          {t('align')}
        </div>
        <Item icon="pi-align-left"   label={t('alignLeft')}     onClick={() => run(() => dispatch({ type: 'ALIGN_ELEMENTS', pageId, elementIds: selIds, alignment: 'left' }))} />
        <Item icon="pi-align-center" label={t('alignCenterH')}  onClick={() => run(() => dispatch({ type: 'ALIGN_ELEMENTS', pageId, elementIds: selIds, alignment: 'center-h' }))} />
        <Item icon="pi-align-right"  label={t('alignRight')}    onClick={() => run(() => dispatch({ type: 'ALIGN_ELEMENTS', pageId, elementIds: selIds, alignment: 'right' }))} />
        <Item icon="pi-arrows-v"     label={t('alignCenterV')}  onClick={() => run(() => dispatch({ type: 'ALIGN_ELEMENTS', pageId, elementIds: selIds, alignment: 'center-v' }))} />
        <Divider />
        <Item icon="pi-arrows-h" label={t('distributeHorizontal')} onClick={() => run(() => dispatch({ type: 'DISTRIBUTE_ELEMENTS', pageId, elementIds: selIds, direction: 'horizontal' }))} />
        <Item icon="pi-arrows-v" label={t('distributeVertical')}   onClick={() => run(() => dispatch({ type: 'DISTRIBUTE_ELEMENTS', pageId, elementIds: selIds, direction: 'vertical' }))} />
        <Divider />
        <Item icon="pi-trash" label={t('deleteN', { count: sel.length })} shortcut="Del" danger onClick={() => run(() => dispatch({ type: 'DELETE_ELEMENT', pageId, elementIds: selIds }))} />
      </>
    );
  }

  // ── Empty canvas context ───────────────────────────────────────────────────
  function emptyMenu() {
    return (
      <>
        <Item icon="pi-clipboard" label={t('paste')} shortcut="Ctrl+V" disabled={!hasClipboard} onClick={() => run(() => dispatch({ type: 'PASTE_ELEMENTS', pageId }))} />
        <Divider />
        <Item icon="pi-check-square" label={t('selectAll')} shortcut="Ctrl+A" onClick={() => run(() => dispatch({ type: 'SELECT_ALL', pageId }))} />
        <Divider />
        <Item
          icon={gridConfig.visible ? 'pi-th-large' : 'pi-th-large'}
          label={gridConfig.visible ? t('hideGrid') : t('showGrid')}
          onClick={() => run(() => dispatch({ type: 'SET_GRID_CONFIG', config: { visible: !gridConfig.visible } }))}
        />
        <Item
          icon="pi-search-minus"
          label={t('resetZoom', { percent: Math.round(zoom * 100) })}
          disabled={zoom === 1}
          onClick={() => run(() => onZoomChange(1))}
          shortcut="Ctrl+0"
        />
      </>
    );
  }

  const menu = (
    <div
      ref={menuRef}
      className="ctx-menu"
      style={{
        position: 'fixed',
        left: state.x,
        top: state.y,
        zIndex: 99999,
        background: 'var(--color-surface, #fff)',
        border: '1px solid var(--color-border)',
        borderRadius: 8,
        boxShadow: '0 8px 32px rgba(0,0,0,0.14), 0 2px 8px rgba(0,0,0,0.08)',
        padding: '4px',
        minWidth: 210,
        userSelect: 'none',
      }}
    >
      {state.context === 'element'      && elementMenu()}
      {state.context === 'multiselect'  && multiselectMenu()}
      {state.context === 'empty'        && emptyMenu()}
    </div>
  );

  return createPortal(menu, document.body);
}
