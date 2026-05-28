'use client';
import React, { useState } from 'react';
import { Button } from 'primereact/button';
import type { CanvasElement } from '@ga10/shared';
import type { CanvasAction } from '@/hooks/useReportCanvas';

const TYPE_ICONS: Record<string, string> = {
  text: 'pi-align-left', table: 'pi-table', chart: 'pi-chart-bar',
  qr: 'pi-qrcode', signature: 'pi-pen-to-square', 'page-number': 'pi-hashtag',
  image: 'pi-image', barcode: 'pi-barcode', subreport: 'pi-file',
  conditional: 'pi-sitemap', shape: 'pi-stop',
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
}

function LayerItem({ element, isSelected, isHovered, index, pageId, dispatch, onSelect, onHover }: LayerItemProps) {
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState('');

  const name = String(element.props['name'] ?? `${element.type} ${index + 1}`);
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
        tooltip={element.visible ? 'Ocultar' : 'Mostrar'}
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
        tooltip={element.locked ? 'Desbloquear' : 'Bloquear'}
        tooltipOptions={{ position: 'left' }}
      />
    </div>
  );
}

export function LayersPanel({ elements, selectedIds, hoveredId, pageId, dispatch, onSelectElement, onHoverElement }: LayersPanelProps) {
  // Render in reverse order (top of stack = first in list)
  const reversed = [...elements].reverse();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <div
        style={{
          padding: '6px 8px',
          borderBottom: '1px solid var(--color-border)',
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--color-text-secondary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        <span>CAPAS ({elements.length})</span>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 4 }}>
        {reversed.length === 0 && (
          <div style={{ padding: 12, textAlign: 'center', fontSize: 12, color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
            Sin elementos. Arrastrá un tipo al canvas.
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
          />
        ))}
      </div>
    </div>
  );
}
