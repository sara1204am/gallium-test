'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getOfficeTree,
  moveOffice,
  deleteOffice,
  type OfficeNode,
} from '@/lib/api/office';
import { ApiError } from '@/lib/api/client';

export function OfficeTreeClient() {
  const router = useRouter();
  const t = useTranslations('dashboardPages');
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | 'root' | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);

  const { data: tree = [], isLoading, error } = useQuery<OfficeNode[], Error>({
    queryKey: ['office-tree'],
    queryFn: getOfficeTree,
  });

  // Auto-expand top-level nodes when tree loads
  useEffect(() => {
    if (tree.length > 0) {
      setExpanded((prev) => {
        const next = new Set(prev);
        for (const n of tree) next.add(n.id);
        return next;
      });
    }
  }, [tree]);

  function toggleExpand(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function onDrop(targetId: string | null) {
    if (!dragging || dragging === targetId) {
      setDragging(null);
      setDropTarget(null);
      return;
    }
    setMoveError(null);
    try {
      await moveOffice(dragging, targetId);
      await queryClient.invalidateQueries({ queryKey: ['office-tree'] });
    } catch (e) {
      setMoveError(resolveError(e, t));
    } finally {
      setDragging(null);
      setDropTarget(null);
    }
  }

  async function onDelete(id: string, name: string | null) {
    if (!window.confirm(t('offices.tree.deleteConfirm', { name: name ?? id }))) return;
    setMoveError(null);
    try {
      await deleteOffice(id);
      await queryClient.invalidateQueries({ queryKey: ['office-tree'] });
    } catch (e) {
      setMoveError(resolveError(e, t));
    }
  }

  if (isLoading) return <p style={styles.muted}>{t('offices.tree.loading')}</p>;
  if (error) return <div style={styles.error}>{resolveError(error, t)}</div>;
  if (tree.length === 0) return <p style={styles.muted}>{t('offices.tree.empty')} <a href="/admin/offices/new" style={styles.link}>{t('offices.tree.emptyLink')}</a></p>;

  return (
    <div>
      {moveError && <div style={{ ...styles.error, marginBottom: 12 }}>{moveError}</div>}

      <div style={styles.hint}>
        {t('offices.tree.hint')}
      </div>

      {/* Root drop zone — make top-level */}
      <div
        style={{
          ...styles.rootZone,
          ...(dropTarget === 'root' ? styles.rootZoneActive : {}),
        }}
        onDragOver={(e) => { e.preventDefault(); setDropTarget('root'); }}
        onDragLeave={() => setDropTarget(null)}
        onDrop={(e) => { e.preventDefault(); onDrop(null); }}
      >
        {t('offices.tree.dropToTopLevel')}
      </div>

      <ul style={styles.tree} >
        {tree.map((node) => (
          <TreeNode
            key={node.id}
            node={node}
            depth={0}
            expanded={expanded}
            dragging={dragging}
            dropTarget={dropTarget}
            onToggle={toggleExpand}
            onDragStart={(id) => setDragging(id)}
            onDragEnd={() => { setDragging(null); setDropTarget(null); }}
            onDragOver={(id) => setDropTarget(id)}
            onDragLeave={() => setDropTarget(null)}
            onDrop={onDrop}
            onEdit={(id) => router.push(`/admin/offices/${id}`)}
            onAddChild={(id) => router.push(`/admin/offices/new?parentId=${id}`)}
            onDelete={onDelete}
          />
        ))}
      </ul>
    </div>
  );
}

interface TreeNodeProps {
  node: OfficeNode;
  depth: number;
  expanded: Set<string>;
  dragging: string | null;
  dropTarget: string | 'root' | null;
  onToggle: (id: string) => void;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
  onDragOver: (id: string) => void;
  onDragLeave: () => void;
  onDrop: (targetId: string | null) => void;
  onEdit: (id: string) => void;
  onAddChild: (id: string) => void;
  onDelete: (id: string, name: string | null) => void;
}

function TreeNode({
  node, depth, expanded, dragging, dropTarget,
  onToggle, onDragStart, onDragEnd, onDragOver, onDragLeave, onDrop,
  onEdit, onAddChild, onDelete,
}: TreeNodeProps) {
  const [showActions, setShowActions] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const t = useTranslations('dashboardPages');
  const isExpanded = expanded.has(node.id);
  const hasChildren = node.children.length > 0;
  const isDragging = dragging === node.id;
  const isDropTarget = dropTarget === node.id;

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowActions(false);
      }
    }
    if (showActions) document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [showActions]);

  return (
    <li style={styles.treeItem} role="treeitem" tabIndex={0} aria-expanded={hasChildren ? isExpanded : undefined}>
      <div
        draggable
        onDragStart={(e) => { e.stopPropagation(); onDragStart(node.id); }}
        onDragEnd={(e) => { e.stopPropagation(); onDragEnd(); }}
        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); onDragOver(node.id); }}
        onDragLeave={(e) => { e.stopPropagation(); onDragLeave(); }}
        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); onDrop(node.id); }}
        style={{
          ...styles.nodeRow,
          paddingLeft: 12 + depth * 20,
          opacity: isDragging ? 0.4 : 1,
          background: isDropTarget ? 'var(--color-primary-hover, #eff6ff)' : 'transparent',
          outline: isDropTarget ? '2px dashed var(--color-primary)' : 'none',
          outlineOffset: -2,
        }}
      >
        {/* Expand toggle */}
        <button
          type="button"
          onClick={() => onToggle(node.id)}
          style={{
            ...styles.toggle,
            visibility: hasChildren ? 'visible' : 'hidden',
          }}
          aria-label={isExpanded ? t('offices.tree.collapse') : t('offices.tree.expand')}
        >
          {isExpanded ? '▾' : '▸'}
        </button>

        {/* Icon */}
        {node.icon && <span style={styles.icon}>{node.icon}</span>}

        {/* Name + code */}
        <span style={styles.nodeName}>
          {node.name ?? node.code}
        </span>
        <span style={styles.nodeCode}>{node.code}</span>

        {/* Status */}
        <span style={{
          ...styles.statusDot,
          background: node.status === false ? '#d1d5db' : '#22c55e',
        }} title={node.status === false ? t('offices.statusInactive') : t('offices.statusActive')} />

        {/* Children count */}
        {hasChildren && (
          <span style={styles.childCount}>{node.children.length}</span>
        )}

        {/* Actions menu */}
        <div ref={menuRef} style={styles.actionsWrap}>
          <button
            type="button"
            style={styles.menuBtn}
            onClick={() => setShowActions((v) => !v)}
            aria-label={t('offices.tree.actionsLabel')}
          >
            ⋮
          </button>
          {showActions && (
            <div style={styles.menu}>
              <button type="button" style={styles.menuItem} onClick={() => { setShowActions(false); onEdit(node.id); }}>
                {t('offices.actions.edit')}
              </button>
              <button type="button" style={styles.menuItem} onClick={() => { setShowActions(false); onAddChild(node.id); }}>
                {t('offices.tree.addChild')}
              </button>
              <button type="button" style={{ ...styles.menuItem, color: 'var(--color-danger, #dc2626)' }} onClick={() => { setShowActions(false); onDelete(node.id, node.name); }}>
                {t('offices.actions.delete')}
              </button>
            </div>
          )}
        </div>
      </div>

      {isExpanded && hasChildren && (
        <>
          {/* biome-ignore lint/a11y/useSemanticElements: role="group" is required by WAI-ARIA tree widget pattern for nested lists */}
          <ul style={styles.tree} role="group">
            {node.children.map((child) => (
              <TreeNode
                key={child.id}
                node={child}
                depth={depth + 1}
                expanded={expanded}
                dragging={dragging}
                dropTarget={dropTarget}
                onToggle={onToggle}
                onDragStart={onDragStart}
                onDragEnd={onDragEnd}
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
                onEdit={onEdit}
                onAddChild={onAddChild}
                onDelete={onDelete}
              />
            ))}
          </ul>
        </>
      )}
    </li>
  );
}

type TFn = (key: string) => string;

function resolveError(e: unknown, t: TFn): string {
  if (e instanceof ApiError) {
    if (e.status === 403) return t('offices.errors.forbidden');
    if (e.code === 'cycle_detected') return t('offices.errors.cycleDetected');
    if (e.code === 'parent_not_found') return t('offices.errors.parentNotFound');
    if (e.code === 'not_found') return t('offices.errors.notFound');
    return t('offices.errors.generic');
  }
  return e instanceof Error ? e.message : t('offices.errors.unknown');
}

const styles: Record<string, React.CSSProperties> = {
  muted: { color: 'var(--color-muted)', fontSize: 14 },
  link: { color: 'var(--color-primary)' },
  error: {
    color: 'var(--color-danger, #dc2626)',
    fontSize: 13,
    background: '#fef2f2',
    border: '1px solid #fecaca',
    borderRadius: 'var(--radius)',
    padding: '8px 10px',
  },
  hint: {
    fontSize: 12,
    color: 'var(--color-muted)',
    marginBottom: 8,
  },
  rootZone: {
    border: '2px dashed var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '8px 14px',
    fontSize: 13,
    color: 'var(--color-muted)',
    textAlign: 'center',
    marginBottom: 12,
    transition: 'border-color 0.15s, background 0.15s',
  },
  rootZoneActive: {
    borderColor: 'var(--color-primary)',
    background: 'var(--color-primary-hover, #eff6ff)',
    color: 'var(--color-primary)',
  },
  tree: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
  },
  treeItem: {
    margin: 0,
    padding: 0,
  },
  nodeRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '7px 12px',
    borderRadius: 'var(--radius)',
    cursor: 'grab',
    position: 'relative',
    userSelect: 'none',
    transition: 'background 0.1s',
  },
  toggle: {
    background: 'none',
    border: 'none',
    padding: '0 2px',
    fontSize: 11,
    color: 'var(--color-muted)',
    cursor: 'pointer',
    lineHeight: 1,
    flexShrink: 0,
    width: 16,
    textAlign: 'center',
  },
  icon: {
    fontSize: 15,
    flexShrink: 0,
  },
  nodeName: {
    fontWeight: 500,
    fontSize: 14,
    flex: 1,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  nodeCode: {
    fontSize: 12,
    color: 'var(--color-muted)',
    background: 'var(--color-surface, #f8fafc)',
    border: '1px solid var(--color-border)',
    borderRadius: 4,
    padding: '1px 5px',
    flexShrink: 0,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: '50%',
    flexShrink: 0,
  },
  childCount: {
    fontSize: 11,
    color: 'var(--color-muted)',
    background: 'var(--color-surface, #f1f5f9)',
    borderRadius: 10,
    padding: '1px 6px',
    flexShrink: 0,
  },
  actionsWrap: {
    position: 'relative',
    flexShrink: 0,
  },
  menuBtn: {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    padding: '0 4px',
    fontSize: 16,
    color: 'var(--color-muted)',
    lineHeight: 1,
    borderRadius: 4,
  },
  menu: {
    position: 'absolute',
    right: 0,
    top: '100%',
    zIndex: 20,
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    boxShadow: '0 4px 12px rgba(0,0,0,0.10)',
    minWidth: 130,
    padding: '4px 0',
  },
  menuItem: {
    display: 'block',
    width: '100%',
    textAlign: 'left',
    background: 'none',
    border: 'none',
    padding: '7px 14px',
    fontSize: 13,
    cursor: 'pointer',
    color: 'var(--color-fg)',
  },
};
