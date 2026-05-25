'use client';

import type React from 'react';
import { useMemo, useState, useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Tree } from 'primereact/tree';
import { Button } from 'primereact/button';
import type { TreeNode } from 'primereact/treenode';
import type { TreeDragDropEvent } from 'primereact/tree';
import type { CatalogRow } from './types';

interface CatalogTreeProps {
  catalogs: CatalogRow[];
  loading?: boolean;
  selectedCatalogId: string | null;
  onSelect: (id: string) => void;
  onAddRoot: () => void;
  onAddChild: (parentId: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onReorder: (nodes: { id: string; parentCatalogId: string | null; sortOrder: number }[]) => void;
  footer?: React.ReactNode;
}

interface CatalogNodeData {
  catalogId: string;
  count: number;
  catalog: CatalogRow;
}

interface CatalogTreeNode extends TreeNode {
  key: string;
  label: string;
  icon: string;
  data: CatalogNodeData;
  children: CatalogTreeNode[];
}

function buildTree(
  catalogs: CatalogRow[],
  parentId: string | null,
): CatalogTreeNode[] {
  return catalogs
    .filter((c) => c.parentCatalogId === parentId)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map((c) => ({
      key: c.id,
      label: c.name ?? c.code,
      icon: `pi ${c.icon ?? 'pi-folder'}`,
      data: { catalogId: c.id, count: c._count.items, catalog: c },
      children: buildTree(catalogs, c.id),
    }));
}

function flattenNodes(
  nodes: TreeNode[],
  parentId: string | null,
): { id: string; parentCatalogId: string | null; sortOrder: number }[] {
  const result: { id: string; parentCatalogId: string | null; sortOrder: number }[] = [];
  nodes.forEach((node, index) => {
    result.push({
      id: node.key as string,
      parentCatalogId: parentId,
      sortOrder: index * 10,
    });
    if (node.children && node.children.length > 0) {
      result.push(...flattenNodes(node.children, node.key as string));
    }
  });
  return result;
}

export function CatalogTree(props: CatalogTreeProps): React.ReactElement {
  const {
    catalogs,
    loading = false,
    selectedCatalogId,
    onSelect,
    onAddRoot,
    onAddChild,
    onEdit,
    onDelete,
    onReorder,
    footer,
  } = props;

  const t = useTranslations('dashboardPages');

  const treeData = useMemo(() => buildTree(catalogs, null), [catalogs]);

  // Track the catalog id that was selected via mouse click so the
  // onSelectionChange handler can skip it (avoids PrimeReact Tree firing the
  // event for the wrong node when a parent with children is clicked).
  const clickedIdRef = useRef<string | null>(null);

  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>(() => {
    const k: Record<string, boolean> = {};
    catalogs.forEach((c) => {
      k[c.id] = true;
    });
    return k;
  });

  useEffect(() => {
    setExpandedKeys((prev) => {
      const next = { ...prev };
      let changed = false;
      catalogs.forEach((c) => {
        if (!(c.id in next)) {
          next[c.id] = true;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [catalogs]);

  // Single-selection mode: selectionKeys is the selected key string, and
  // onSelectionChange returns that key as a string.
  const selectionKeys = selectedCatalogId ?? undefined;

  function nodeTemplate(node: TreeNode): React.ReactElement {
    const data = node.data as CatalogNodeData;
    return (
      <div
        className="tree-node-row"
        onClick={() => {
          // Authoritative mouse-click path: record intent and navigate directly.
          clickedIdRef.current = data.catalogId;
          onSelect(data.catalogId);
        }}
      >
        <span className="tree-node-label">{node.label}</span>
        <span className="tree-node-count">{data.count}</span>
        <span className="tree-node-actions">
          <button
            type="button"
            title={t('catalogs.workbench.addChildCatalog')}
            onClick={(e) => {
              e.stopPropagation();
              onAddChild(data.catalogId);
            }}
          >
            <i className="pi pi-plus" />
          </button>
          <button
            type="button"
            title={t('catalogs.workbench.edit')}
            onClick={(e) => {
              e.stopPropagation();
              onEdit(data.catalogId);
            }}
          >
            <i className="pi pi-pencil" />
          </button>
          <button
            type="button"
            className="danger"
            title={t('catalogs.workbench.delete')}
            onClick={(e) => {
              e.stopPropagation();
              onDelete(data.catalogId);
            }}
          >
            <i className="pi pi-trash" />
          </button>
        </span>
      </div>
    );
  }

  function handleDragDrop(e: TreeDragDropEvent): void {
    const reordered = flattenNodes(e.value, null);
    onReorder(reordered);
  }

  return (
    <aside className="app-sidebar">
      <div className="sidebar-header">
        <h2>
          {t('catalogs.workbench.appTitle')}
          {loading && (
            <i
              className="pi pi-spin pi-spinner"
              style={{ fontSize: 11, marginLeft: 8, color: '#6366f1', verticalAlign: 'middle' }}
            />
          )}
        </h2>
        <Button
          icon="pi pi-plus"
          label={t('catalogs.workbench.newRootCatalog')}
          size="small"
          severity="secondary"
          text
          onClick={onAddRoot}
          style={{ fontSize: 12 }}
        />
      </div>
      <div className="sidebar-tree">
        {loading && catalogs.length === 0 ? (
          <div style={{ padding: '40px 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, color: '#6b7280' }}>
            <i className="pi pi-spin pi-spinner" style={{ fontSize: 22, color: '#6366f1' }} />
          </div>
        ) : (
          <Tree
            value={treeData}
            selectionMode="single"
            selectionKeys={selectionKeys}
            onSelectionChange={(e) => {
              // Skip when this was already handled by onClick above (mouse path).
              if (clickedIdRef.current) {
                clickedIdRef.current = null;
                return;
              }
              // Keyboard-navigation path.
              if (typeof e.value === 'string') {
                onSelect(e.value);
              } else if (e.value && typeof e.value === 'object') {
                const keys = Object.keys(e.value as Record<string, boolean>);
                if (keys[0]) {
                  onSelect(keys[0]);
                }
              }
            }}
            expandedKeys={expandedKeys}
            onToggle={(e) => setExpandedKeys(e.value as Record<string, boolean>)}
            nodeTemplate={nodeTemplate}
            dragdropScope="catalogs"
            onDragDrop={handleDragDrop}
            emptyMessage=" "
          />
        )}
      </div>
      {footer && <div className="sidebar-footer">{footer}</div>}
    </aside>
  );
}
