'use client';

/**
 * TreeNode — recursive tree row component.
 * Ports prototype offices-tree.jsx lines 156-234.
 * Class names per spec §7.3 (EXACT): tree-row, tree-row--root, tr-toggle,
 * tr-icon, tr-label, tr-name, tr-city, tr-meta, tr-count, tr-action,
 * tree-children.
 * Drag-and-drop preserved from office-tree-client.tsx (draggable rows,
 * opacity/drop-target styles, onDragStart/onDragOver/onDrop/onDragEnd).
 */

import type React from 'react';
import { useTranslations } from 'next-intl';
import { TypeBadge } from '@/components/offices/badges';
import { CodeBadge } from '@/components/offices/badges';
import { StatusDot } from '@/components/offices/badges';
import type { OfficeRow } from '@/lib/api/office';

// ─── TreeDnd interface ────────────────────────────────────────────────────────
// Mirrors the DnD props that office-tree-client.tsx threads to its inner
// TreeNode: dragging/dropTarget state live in the parent; the row only
// calls the four handlers below.  onDragOver receives the native event so the
// handler can call e.preventDefault().

export interface TreeDnd {
  /** ID of the node currently being dragged (null when idle). */
  draggingId: string | null;
  /** ID of the node currently highlighted as a drop target (null when idle). */
  dropTargetId: string | 'root' | null;
  /** Called when the user starts dragging this node. */
  onDragStart: (id: string) => void;
  /** Called on dragover — receives the native event so the handler can call
   *  e.preventDefault() to allow the drop. */
  onDragOver: (e: React.DragEvent, id: string) => void;
  /** Called when a node is dropped onto this node. */
  onDrop: (targetId: string | null) => void;
  /** Called when drag ends (on dragend or dragleave). */
  onDragEnd: () => void;
}

// ─── Props ────────────────────────────────────────────────────────────────────

export interface TreeNodeProps {
  office: OfficeRow;
  /** The (possibly filtered) flat list used to locate children. */
  offices: OfficeRow[];
  depth: number;
  expandedKeys: Record<string, boolean>;
  onToggle: (id: string) => void;
  onPreview: (id: string) => void;
  /** Opens the actions menu for this node — fired by the ⋮ button. */
  onMenu: (e: React.MouseEvent, office: OfficeRow) => void;
  dnd: TreeDnd;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function TreeNode({
  office,
  offices,
  depth,
  expandedKeys,
  onToggle,
  onPreview,
  onMenu,
  dnd,
}: TreeNodeProps) {
  const t = useTranslations('dashboardPages.offices.tree');
  const children = offices.filter(
    (o) => o.officeDependencyId === office.id && !o.softDelete,
  );
  const hasChildren = children.length > 0;
  const isExpanded = !!expandedKeys[office.id];

  const isDragging = dnd.draggingId === office.id;
  const isDropTarget = dnd.dropTargetId === office.id;

  return (
    <div>
      {/* ── Row ────────────────────────────────────────────────────────── */}
      <div
        className={`tree-row${depth === 0 ? ' tree-row--root' : ''}${isDropTarget ? ' tree-row--drop-target' : ''}`}
        style={{
          opacity: isDragging ? 0.4 : 1,
          ...(isDropTarget
            ? { background: '#eff6ff', outline: '2px dashed var(--color-primary, #3b82f6)', outlineOffset: -2 }
            : {}),
        }}
        draggable
        onClick={() => onPreview(office.id)}
        title={office.address ?? office.name ?? office.code}
        onDragStart={(e) => { e.stopPropagation(); dnd.onDragStart(office.id); }}
        onDragEnd={(e) => { e.stopPropagation(); dnd.onDragEnd(); }}
        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); dnd.onDragOver(e, office.id); }}
        onDragLeave={(e) => { e.stopPropagation(); dnd.onDragEnd(); }}
        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); dnd.onDrop(office.id); }}
      >
        {/* Toggle */}
        <button
          type="button"
          className="tr-toggle"
          style={{ visibility: hasChildren ? 'visible' : 'hidden' }}
          onClick={(e) => { e.stopPropagation(); onToggle(office.id); }}
          aria-label={isExpanded ? t('collapse') : t('expand')}
        >
          <i
            className={`pi ${isExpanded ? 'pi-chevron-down' : 'pi-chevron-right'}`}
            style={{ fontSize: 9 }}
          />
        </button>

        {/* Icon */}
        <span className="tr-icon">
          {office.icon ? (
            office.icon
          ) : (
            <i className="pi pi-building" style={{ fontSize: 13, color: '#94a3b8' }} />
          )}
        </span>

        {/* Name + city */}
        <span className="tr-label">
          <span className="tr-name">{office.name ?? office.code}</span>
          {office.cityCt && depth > 0 && (
            <span className="tr-city">
              {office.cityCt}
              {office.countryCt && office.countryCt !== 'United States'
                ? `, ${office.countryCt}`
                : ''}
            </span>
          )}
        </span>

        {/* Meta badges */}
        <span className="tr-meta">
          {office.typeId && <TypeBadge typeId={office.typeId} small />}
          <CodeBadge code={office.code} />
          <StatusDot status={office.status} />
          {hasChildren && (
            <span className="tr-count">{children.length}</span>
          )}
        </span>

        {/* ⋮ actions */}
        <button
          type="button"
          className="tr-action"
          onClick={(e) => { e.stopPropagation(); onMenu(e, office); }}
          title="Actions"
          aria-label="Actions"
        >
          <i className="pi pi-ellipsis-v" style={{ fontSize: 12 }} />
        </button>
      </div>

      {/* ── Children ───────────────────────────────────────────────────── */}
      {isExpanded && hasChildren && (
        <div className="tree-children">
          {children.map((child) => (
            <TreeNode
              key={child.id}
              office={child}
              offices={offices}
              depth={depth + 1}
              expandedKeys={expandedKeys}
              onToggle={onToggle}
              onPreview={onPreview}
              onMenu={onMenu}
              dnd={dnd}
            />
          ))}
        </div>
      )}
    </div>
  );
}
