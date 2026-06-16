'use client';

/**
 * TreeNode — recursive tree row component.
 * Ports prototype offices-tree.jsx lines 156-234.
 * Class names per spec §7.3 (EXACT): tree-row, tree-row--root, tr-toggle,
 * tr-icon, tr-label, tr-name, tr-city, tr-meta, tr-count, tr-action,
 * tree-children.
 * Drag-and-drop is pointer-based (see office-tree-client.tsx): the row only
 * reports pointer-down + carries a data-office-id; the parent decides
 * drag-vs-click and resolves drop targets via elementFromPoint.
 */

import type React from 'react';
import { useTranslations } from 'next-intl';
import { TypeBadge } from '@/components/offices/badges';
import { CodeBadge } from '@/components/offices/badges';
import { StatusDot } from '@/components/offices/badges';
import type { OfficeRow } from '@/lib/api/office';

// ─── TreeDnd interface ────────────────────────────────────────────────────────
// dragging/dropTarget state live in the parent; the row only reports the initial
// pointer-down. The parent's global pointer listeners take over from there.

export interface TreeDnd {
  /** ID of the node currently being dragged (null when idle). */
  draggingId: string | null;
  /** ID of the node currently highlighted as a drop target (null when idle). */
  dropTargetId: string | 'root' | null;
  /** ID of the node whose move mutation is in flight — shows an inline spinner. */
  movingId: string | null;
  /** Called on pointer-down on a row. The parent decides drag-vs-click from the
   *  subsequent pointer movement — native HTML5 drag was unreliable and lost to
   *  the row click that opens the preview. */
  onPointerDown: (e: React.PointerEvent, id: string) => void;
}

// ─── Props ────────────────────────────────────────────────────────────────────

export interface TreeNodeProps {
  office: OfficeRow;
  /** The (possibly filtered) flat list used to locate children. */
  offices: OfficeRow[];
  depth: number;
  expandedKeys: Record<string, boolean>;
  onToggle: (id: string) => void;
  /** Expand/collapse this node's WHOLE branch (Alt/Shift-click the chevron). */
  onToggleSubtree: (id: string, expand: boolean) => void;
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
  onToggleSubtree,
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
  const isMoving = dnd.movingId === office.id;

  return (
    <div>
      {/* ── Row ────────────────────────────────────────────────────────── */}
      <div
        className={`tree-row${depth === 0 ? ' tree-row--root' : ''}${isDropTarget ? ' tree-row--drop-target' : ''}`}
        data-office-id={office.id}
        style={{
          // Dragged row: a translucent primary fill + inset ring so it's
          // unmistakably "the one being moved".
          ...(isDragging
            ? {
                background: 'color-mix(in srgb, var(--color-primary, #3b82f6) 22%, transparent)',
                boxShadow: 'inset 0 0 0 1.5px var(--color-primary, #3b82f6)',
              }
            : {}),
          ...(isDropTarget
            ? { background: '#eff6ff', outline: '2px dashed var(--color-primary, #3b82f6)', outlineOffset: -2 }
            : {}),
          // While its move is being saved: dim + block re-interaction.
          ...(isMoving ? { opacity: 0.6, pointerEvents: 'none' } : {}),
        }}
        title={office.address ?? office.name ?? office.code}
        onPointerDown={(e) => dnd.onPointerDown(e, office.id)}
      >
        {/* Toggle */}
        <button
          type="button"
          className="tr-toggle"
          style={{ visibility: hasChildren ? 'visible' : 'hidden' }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            // Alt/Shift-click toggles the WHOLE branch, plain click one node.
            if (e.altKey || e.shiftKey) onToggleSubtree(office.id, !isExpanded);
            else onToggle(office.id);
          }}
          aria-label={isExpanded ? t('collapse') : t('expand')}
          title={t('level.altClickHint')}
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
          {isMoving && (
            <i
              className="pi pi-spin pi-spinner"
              style={{ fontSize: 12, color: 'var(--color-primary, #3b82f6)' }}
              role="img"
              aria-label={t('moving')}
              title={t('moving')}
            />
          )}
          {office.typeId && <TypeBadge typeId={office.typeId} small />}
          <CodeBadge code={office.code} />
          <StatusDot status={office.status} />
          {hasChildren && (
            <span className="tr-count" title={t('childCount', { count: children.length })}>
              <i className="pi pi-sitemap" style={{ fontSize: 9, marginRight: 3 }} aria-hidden="true" />
              {children.length}
            </span>
          )}
        </span>

        {/* ⋮ actions */}
        <button
          type="button"
          className="tr-action"
          onPointerDown={(e) => e.stopPropagation()}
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
              onToggleSubtree={onToggleSubtree}
              onMenu={onMenu}
              dnd={dnd}
            />
          ))}
        </div>
      )}
    </div>
  );
}
