'use client';

import './offices.css';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  createOffice,
  deleteOffice,
  getOfficeTree,
  moveOffice,
  type OfficeNode,
  type OfficeRow,
} from '@/lib/api/office';
import { ApiError } from '@/lib/api/client';
import { useToast } from '@/context/ToastContext';
import { SkeletonRows } from '@/components/offices/SkeletonRows';

import { useTreeState } from './hooks/useTreeState';
import { TreeSearch } from './components/TreeSearch';
import { TreeNode, type TreeDnd } from './components/TreeNode';
import {
  TreeNodeActions,
  type TreeNodeActionsHandle,
} from './components/TreeNodeActions';
import { NodePreviewDialog } from './components/NodePreviewDialog';
import { QuickAddDialog } from './components/QuickAddDialog';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Recursively flatten a nested OfficeNode tree into a flat OfficeRow array. */
function flattenTree(nodes: OfficeNode[]): OfficeRow[] {
  const result: OfficeRow[] = [];
  function walk(list: OfficeNode[]) {
    for (const { children, ...row } of list) {
      result.push(row as OfficeRow);
      if (children.length) walk(children);
    }
  }
  walk(nodes);
  return result;
}

type TFn = ReturnType<typeof useTranslations>;

function resolveError(e: unknown, t: TFn): string {
  if (e instanceof ApiError) {
    if (e.status === 403) return t('errors.forbidden');
    if (e.code === 'cycle_detected') return t('errors.cycleDetected');
    if (e.code === 'parent_not_found') return t('errors.parentNotFound');
    if (e.code === 'not_found') return t('errors.notFound');
    return t('errors.generic');
  }
  return e instanceof Error ? e.message : t('errors.unknown');
}

// ─── Component ────────────────────────────────────────────────────────────────

export function OfficeTreeClient() {
  const router = useRouter();
  const t = useTranslations('dashboardPages.offices');
  const queryClient = useQueryClient();
  const toast = useToast();

  // ── Data fetching ──────────────────────────────────────────────────────────

  const { data: tree = [], isLoading, error } = useQuery<OfficeNode[], Error>({
    queryKey: ['office-tree'],
    queryFn: getOfficeTree,
  });

  const flatOffices = useMemo(() => flattenTree(tree), [tree]);

  // ── Tree state (search + expand) ───────────────────────────────────────────

  const {
    expandedKeys,
    toggleExpand,
    forceExpand,
    expandAll,
    collapseAll,
    filter,
    setFilter,
    filteredIds,
    visibleRoots,
  } = useTreeState(flatOffices);

  // Show the whole tree expanded on entry (once data first loads). The user can
  // still collapse/expand afterwards — the ref guard prevents re-expanding on
  // later refetches (create/delete/move).
  const didInitialExpand = useRef(false);
  useEffect(() => {
    if (didInitialExpand.current || flatOffices.length === 0) return;
    didInitialExpand.current = true;
    expandAll();
  }, [flatOffices.length, expandAll]);

  // ── DnD state ─────────────────────────────────────────────────────────────

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | 'root' | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);

  // ── Dialog state ──────────────────────────────────────────────────────────

  const [previewId, setPreviewId] = useState<string | null>(null);
  const [quickAddParentId, setQuickAddParentId] = useState<string | null>(null);

  // ── Refs ───────────────────────────────────────────────────────────────────

  const actionsRef = useRef<TreeNodeActionsHandle>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // ── Keyboard shortcut: / focuses search ────────────────────────────────────

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  // ── Mutations ──────────────────────────────────────────────────────────────

  const moveMutation = useMutation({
    mutationFn: ({ id, parentId }: { id: string; parentId: string | null }) =>
      moveOffice(id, parentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['office-tree'] });
    },
    onError: (e: unknown) => {
      setMoveError(resolveError(e, t));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteOffice(id),
    onSuccess: (_data, id) => {
      const office = flatOffices.find((o) => o.id === id);
      queryClient.invalidateQueries({ queryKey: ['office-tree'] });
      toast.success(t('tree.deleteSuccess', { name: office?.name ?? office?.code ?? id }));
    },
    onError: (e: unknown) => {
      setMoveError(resolveError(e, t));
    },
  });

  const createMutation = useMutation({
    mutationFn: createOffice,
    onSuccess: (newOffice, vars) => {
      queryClient.invalidateQueries({ queryKey: ['office-tree'] });
      if (vars.parentId) {
        forceExpand(vars.parentId);
      }
      toast.success(t('tree.createSuccess', { name: newOffice.name ?? newOffice.code }));
      setQuickAddParentId(null);
    },
    onError: (e: unknown) => {
      toast.error(resolveError(e, t));
    },
  });

  // ── DnD handlers ──────────────────────────────────────────────────────────

  const handleDragStart = useCallback((id: string) => {
    setDraggingId(id);
    setMoveError(null);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, id: string) => {
    e.preventDefault();
    setDropTargetId(id);
  }, []);

  const handleDragEnd = useCallback(() => {
    setDraggingId(null);
    setDropTargetId(null);
  }, []);

  async function handleDrop(targetId: string | null) {
    if (!draggingId || draggingId === targetId) {
      setDraggingId(null);
      setDropTargetId(null);
      return;
    }
    setMoveError(null);
    moveMutation.mutate({ id: draggingId, parentId: targetId });
    setDraggingId(null);
    setDropTargetId(null);
  }

  const dnd: TreeDnd = useMemo(
    () => ({
      draggingId,
      dropTargetId,
      onDragStart: handleDragStart,
      onDragOver: handleDragOver,
      onDrop: handleDrop,
      onDragEnd: handleDragEnd,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draggingId, dropTargetId, handleDragStart, handleDragOver, handleDragEnd],
  );

  // ── Action handlers ────────────────────────────────────────────────────────

  const handleEdit = useCallback(
    (id: string) => router.push(`/admin/offices/${id}/edit`),
    [router],
  );

  const handleAddChild = useCallback(
    (id: string) => router.push(`/admin/offices/new?parentId=${id}`),
    [router],
  );

  const handleViewDetail = useCallback(
    (id: string) => router.push(`/admin/offices/${id}`),
    [router],
  );

  const handleQuickAdd = useCallback((id: string) => {
    setQuickAddParentId(id);
  }, []);

  const handleDelete = useCallback(
    (office: OfficeRow) => {
      deleteMutation.mutate(office.id);
    },
    [deleteMutation],
  );

  const handleMenu = useCallback(
    (e: React.MouseEvent, office: OfficeRow) => {
      actionsRef.current?.toggle(e, office);
    },
    [],
  );

  // ── Derived values for render ──────────────────────────────────────────────

  const activeCount = useMemo(
    () => flatOffices.filter((o) => !o.softDelete && o.status).length,
    [flatOffices],
  );

  // When filtering, restrict children lookups to the matched set; otherwise use all non-deleted.
  const treeNodesForRender = useMemo<OfficeRow[]>(() => {
    if (filteredIds) {
      return flatOffices.filter((o) => !o.softDelete && filteredIds.has(o.id));
    }
    return flatOffices.filter((o) => !o.softDelete);
  }, [flatOffices, filteredIds]);

  const previewOffice = useMemo(
    () => (previewId ? (flatOffices.find((o) => o.id === previewId) ?? null) : null),
    [previewId, flatOffices],
  );

  const quickAddParent = useMemo(
    () =>
      quickAddParentId
        ? (flatOffices.find((o) => o.id === quickAddParentId) ?? null)
        : null,
    [quickAddParentId, flatOffices],
  );

  const existingCodes = useMemo(
    () => flatOffices.filter((o) => !o.softDelete).map((o) => o.code),
    [flatOffices],
  );

  // ── Render ─────────────────────────────────────────────────────────────────

  if (error) {
    return (
      <div style={styles.errorBanner}>
        {resolveError(error, t)}
      </div>
    );
  }

  return (
    <div style={styles.container}>
      {/* ── Toolbar ───────────────────────────────────────────────────── */}
      <TreeSearch
        filter={filter}
        onFilter={setFilter}
        count={activeCount}
        onExpandAll={expandAll}
        onCollapseAll={collapseAll}
        searchRef={searchRef}
      />

      {/* ── Move/cycle error banner ────────────────────────────────────── */}
      {moveError && (
        <div style={{ ...styles.errorBanner, margin: '8px 12px 0' }}>
          {moveError}
        </div>
      )}

      {/* ── Root drop zone ────────────────────────────────────────────── */}
      <div
        style={{
          ...styles.rootZone,
          ...(dropTargetId === 'root' ? styles.rootZoneActive : {}),
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDropTargetId('root');
        }}
        onDragLeave={() => setDropTargetId(null)}
        onDrop={(e) => {
          e.preventDefault();
          handleDrop(null);
        }}
      >
        {t('tree.dropToTopLevel')}
      </div>

      {/* ── Tree body ─────────────────────────────────────────────────── */}
      <div className="tree-body">
        {isLoading ? (
          <SkeletonRows count={10} />
        ) : visibleRoots.length === 0 ? (
          filter ? (
            /* No-results empty state */
            <div className="tree-empty" style={styles.empty}>
              <i className="pi pi-search" style={{ fontSize: 32, color: '#94a3b8' }} />
              <p style={styles.emptyText}>
                {t('tree.noResults', { query: filter })}
              </p>
              <button
                type="button"
                style={styles.emptyBtn}
                onClick={() => setFilter('')}
              >
                {t('tree.clearSearch')}
              </button>
            </div>
          ) : (
            /* Empty tree state */
            <div className="tree-empty" style={styles.empty}>
              <i className="pi pi-building" style={{ fontSize: 32, color: '#94a3b8' }} />
              <p style={styles.emptyText}>{t('tree.empty')}</p>
              <button
                type="button"
                style={styles.emptyBtn}
                onClick={() => router.push('/admin/offices/new')}
              >
                {t('tree.emptyLink')}
              </button>
            </div>
          )
        ) : (
          <div className="tree-inner">
            {/* Filter result banner */}
            {filteredIds && (
              <div className="tree-filter-banner">
                <i className="pi pi-filter" />
                {t('tree.resultCount', { count: filteredIds.size, query: filter })}
              </div>
            )}

            {/* Tree rows */}
            {visibleRoots.map((root) => (
              <TreeNode
                key={root.id}
                office={root}
                offices={treeNodesForRender}
                depth={0}
                expandedKeys={expandedKeys}
                onToggle={toggleExpand}
                onPreview={(id) => setPreviewId(id)}
                onMenu={handleMenu}
                dnd={dnd}
              />
            ))}
          </div>
        )}
      </div>

      {/* ── Shared context-menu (mounted once) ────────────────────────── */}
      <TreeNodeActions
        ref={actionsRef}
        onEdit={handleEdit}
        onAddChild={handleAddChild}
        onQuickAdd={handleQuickAdd}
        onViewDetail={handleViewDetail}
        onDelete={handleDelete}
      />

      {/* ── Node preview dialog ────────────────────────────────────────── */}
      <NodePreviewDialog
        office={previewOffice}
        offices={flatOffices}
        visible={previewOffice !== null}
        onHide={() => setPreviewId(null)}
        onEdit={(id) => {
          setPreviewId(null);
          handleEdit(id);
        }}
        onViewDetail={(id) => {
          setPreviewId(null);
          handleViewDetail(id);
        }}
      />

      {/* ── Quick-add dialog ───────────────────────────────────────────── */}
      <QuickAddDialog
        visible={quickAddParentId !== null}
        parentId={quickAddParentId}
        parentName={quickAddParent?.name ?? quickAddParent?.code ?? null}
        existingCodes={existingCodes}
        pending={createMutation.isPending}
        onHide={() => setQuickAddParentId(null)}
        onAdd={({ code, name, typeId, parentId }) =>
          createMutation.mutate({
            code,
            name: name ?? undefined,
            typeId: typeId ?? undefined,
            parentId: parentId ?? undefined,
          })
        }
      />
    </div>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles: Record<string, React.CSSProperties> = {
  container: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    border: '1px solid #e5e7eb',
    borderRadius: 10,
    overflow: 'hidden',
    background: '#fff',
  },
  errorBanner: {
    color: 'var(--color-danger, #dc2626)',
    fontSize: 13,
    background: '#fef2f2',
    border: '1px solid #fecaca',
    borderRadius: 'var(--radius)',
    padding: '8px 10px',
  },
  rootZone: {
    border: '2px dashed var(--color-border, #e2e8f0)',
    borderRadius: 'var(--radius)',
    padding: '8px 14px',
    fontSize: 13,
    color: 'var(--color-muted)',
    textAlign: 'center',
    margin: '8px 12px',
    transition: 'border-color 0.15s, background 0.15s',
  },
  rootZoneActive: {
    borderColor: 'var(--color-primary, #3b82f6)',
    background: 'var(--color-primary-hover, #eff6ff)',
    color: 'var(--color-primary, #3b82f6)',
  },
  empty: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: '48px 16px',
    color: '#94a3b8',
  },
  emptyText: {
    margin: 0,
    fontSize: 14,
    color: '#64748b',
  },
  emptyBtn: {
    background: 'var(--color-primary, #3b82f6)',
    color: '#fff',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '7px 18px',
    fontSize: 13,
    cursor: 'pointer',
    fontFamily: 'inherit',
    transition: 'background 0.15s',
  },
};
