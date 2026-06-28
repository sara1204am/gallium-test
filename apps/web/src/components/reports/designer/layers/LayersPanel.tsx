'use client';
import type React from 'react';
import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import type { CanvasElement } from '@ga10/shared';
import type { CanvasAction } from '@/hooks/useReportCanvas';

const TYPE_ICONS: Record<string, string> = {
  text: 'pi-align-left', table: 'pi-table', chart: 'pi-chart-bar',
  qr: 'pi-qrcode', signature: 'pi-pen-to-square', 'page-number': 'pi-hashtag',
  image: 'pi-image', barcode: 'pi-barcode',
  conditional: 'pi-sitemap', shape: 'pi-stop',
};

// Maps element `type` enum values to translation key suffixes for display names.
const TYPE_LABEL_KEY: Record<string, string> = {
  text: 'elementText', table: 'elementTable', chart: 'elementChart',
  qr: 'elementQr', signature: 'elementSignature', 'page-number': 'elementPageNumber',
  image: 'elementImage', barcode: 'elementBarcode',
  conditional: 'elementConditional', shape: 'elementShape',
};

interface LayersPanelProps {
  elements: CanvasElement[];
  selectedIds: string[];
  hoveredId: string | null;
  pageId: string;
  dispatch: React.Dispatch<CanvasAction>;
  onSelectElement: (id: string, multi: boolean) => void;
  onHoverElement: (id: string | null) => void;
}

interface LayerItemProps {
  element: CanvasElement;
  isSelected: boolean;
  isHovered: boolean;
  index: number;
  pageId: string;
  dispatch: React.Dispatch<CanvasAction>;
  onSelect: (id: string, multi: boolean) => void;
  onHover: (id: string | null) => void;
  onReorderStart: (id: string) => void;
  onReorderDrop: (toArrayIndex: number) => void;
}

function LayerItem({ element, isSelected, isHovered, index, pageId, dispatch, onSelect, onHover, onReorderStart, onReorderDrop }: LayerItemProps) {
  const t = useTranslations('reports.designer.layers');
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState('');

  const typeLabelKey = TYPE_LABEL_KEY[element.type];
  const typeLabel = typeLabelKey ? t(typeLabelKey) : element.type;
  const name = String(element.props['name'] ?? `${typeLabel} ${index + 1}`);
  const icon = TYPE_ICONS[element.type] ?? 'pi-question';
  const isGroup = Boolean(element.props['isGroup']);

  function startEdit() {
    setEditing(true);
    setEditValue(name);
  }

  function commitEdit() {
    if (editValue.trim()) {
      dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: element.id, patch: { props: { ...element.props, name: editValue.trim() } } });
    }
    setEditing(false);
  }

  return (
    <div
      draggable={!editing}
      onDragStart={(e) => { e.stopPropagation(); onReorderStart(element.id); }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); onReorderDrop(index); }}
      onMouseEnter={() => onHover(element.id)}
      onMouseLeave={() => onHover(null)}
      onClick={(e) => onSelect(element.id, e.ctrlKey || e.metaKey || e.shiftKey)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: '4px 8px',
        borderRadius: 4,
        cursor: 'pointer',
        background: isSelected
          ? 'var(--color-primary-bg, rgba(99,102,241,0.08))'
          : isHovered
            ? 'var(--color-surface-secondary, #f9fafb)'
            : 'transparent',
        border: isSelected ? '1px solid var(--color-primary, #6366f1)' : '1px solid transparent',
        userSelect: 'none',
      }}
    >
      {/* Type icon */}
      <i className={`pi ${icon}`} style={{ fontSize: 12, color: 'var(--color-text-secondary)', flexShrink: 0 }} />

      {/* Name */}
      <div style={{ flex: 1, minWidth: 0 }}>
        {editing ? (
          <input
            // biome-ignore lint/a11y/noAutofocus: intentional — focus the inline rename field when edit mode opens on user action
            autoFocus
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onBlur={commitEdit}
            onKeyDown={(e) => { if (e.key === 'Enter') commitEdit(); if (e.key === 'Escape') setEditing(false); }}
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', fontSize: 12, border: 'none', outline: '1px solid var(--color-primary)', borderRadius: 2, padding: '0 2px' }}
          />
        ) : (
          <span
            onDoubleClick={(e) => { e.stopPropagation(); startEdit(); }}
            style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}
          >
            {isGroup && <i className="pi pi-objects-column" style={{ fontSize: 10, marginRight: 3 }} />}
            {name}
          </span>
        )}
      </div>

      {/* Visibility toggle */}
      <Button
        icon={element.visible ? 'pi pi-eye' : 'pi pi-eye-slash'}
        rounded text size="small"
        severity="secondary"
        style={{ width: 20, height: 20, padding: 0, flexShrink: 0, opacity: element.visible ? 1 : 0.4 }}
        onClick={(e) => {
          e.stopPropagation();
          dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: element.id, patch: { visible: !element.visible } });
        }}
        tooltip={element.visible ? t('hide') : t('show')}
        tooltipOptions={{ position: 'left' }}
      />

      {/* Lock toggle */}
      <Button
        icon={element.locked ? 'pi pi-lock' : 'pi pi-lock-open'}
        rounded text size="small"
        severity="secondary"
        style={{ width: 20, height: 20, padding: 0, flexShrink: 0, opacity: element.locked ? 1 : 0.4 }}
        onClick={(e) => {
          e.stopPropagation();
          dispatch({ type: element.locked ? 'UNLOCK_ELEMENT' : 'LOCK_ELEMENT', pageId, elementId: element.id });
        }}
        tooltip={element.locked ? t('unlock') : t('lock')}
        tooltipOptions={{ position: 'left' }}
      />
    </div>
  );
}

export function LayersPanel({ elements, selectedIds, hoveredId, pageId, dispatch, onSelectElement, onHoverElement }: LayersPanelProps) {
  const t = useTranslations('reports.designer.layers');
  // Start collapsed=false to match SSR (localStorage is client-only); read the
  // persisted value after mount to avoid a hydration mismatch.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try { setCollapsed(localStorage.getItem('rpt-layers-collapsed') === 'true'); } catch { /* ignore */ }
  }, []);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  // Drag-to-reorder (C-11): drop a layer onto another → move it to that array
  // index (z-order). Dropping a layer onto itself is a no-op.
  function handleReorderDrop(toArrayIndex: number) {
    if (draggingId) {
      dispatch({ type: 'REORDER_ELEMENT', pageId, elementId: draggingId, toIndex: toArrayIndex });
    }
    setDraggingId(null);
  }

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    try { localStorage.setItem('rpt-layers-collapsed', String(next)); } catch { /* ignore */ }
  }

  const reversed = [...elements].reverse();

  return (
    <div style={{
      width: collapsed ? 34 : 200,
      flexShrink: 0,
      display: 'flex',
      flexDirection: 'column',
      background: 'var(--color-surface, #fff)',
      borderRight: '1px solid var(--color-border)',
      transition: 'width 0.18s ease',
      overflow: 'hidden',
    }}>

      {/* Header — mismo estilo que ComponentPalette */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: collapsed ? 'center' : 'space-between',
        padding: collapsed ? '7px 0' : '7px 10px',
        borderBottom: '1px solid var(--color-border)',
        flexShrink: 0,
        minHeight: 34,
      }}>
        {!collapsed && (
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.7, color: 'var(--color-text-secondary)', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
            {t('title')} <span style={{ fontWeight: 400 }}>({elements.length})</span>
          </span>
        )}
        <button
          type="button"
          onClick={toggleCollapsed}
          title={collapsed ? t('expand') : t('collapse')}
          style={{
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            padding: 4,
            borderRadius: 4,
            color: 'var(--color-text-secondary)',
            display: 'flex',
            alignItems: 'center',
            lineHeight: 1,
          }}
        >
          <i className={`pi pi-chevron-${collapsed ? 'right' : 'left'}`} style={{ fontSize: 10 }} />
        </button>
      </div>

      {/* Layer list — visible solo cuando expandido */}
      {!collapsed && (
        <div style={{ flex: 1, overflowY: 'auto', padding: 4 }}>
          {reversed.length === 0 && (
            <div style={{ padding: 12, textAlign: 'center', fontSize: 12, color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
              {t('empty')}
            </div>
          )}
          {reversed.map((el, idx) => (
            <LayerItem
              key={el.id}
              element={el}
              isSelected={selectedIds.includes(el.id)}
              isHovered={hoveredId === el.id}
              index={elements.length - 1 - idx}
              pageId={pageId}
              dispatch={dispatch}
              onSelect={onSelectElement}
              onHover={onHoverElement}
              onReorderStart={setDraggingId}
              onReorderDrop={handleReorderDrop}
            />
          ))}
        </div>
      )}
    </div>
  );
}
