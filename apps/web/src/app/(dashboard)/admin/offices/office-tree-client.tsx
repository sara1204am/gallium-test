'use client';

import './offices.css';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { confirmDialog, ConfirmDialog } from 'primereact/confirmdialog';

import {
  createOffice,
  deleteOffice,
  getOfficeStats,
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
import { OfficeEditDialog } from '@/components/offices/OfficeEditDialog';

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
    if (e.code === 'office_has_dependents') return t('errors.officeHasDependents');
    if (e.code === 'not_found') return t('errors.notFound');
    return t('errors.generic');
  }
  return e instanceof Error ? e.message : t('errors.unknown');
}

// Dedicated group so the move confirmation targets ONLY this dialog instance and
// never collides with the app-wide / delete ConfirmDialogs (same reasoning as
// TreeNodeActions' OFFICE_CONFIRM_GROUP).
const OFFICE_MOVE_CONFIRM_GROUP = 'offices-tree-move';

// ─── Component ────────────────────────────────────────────────────────────────

export function OfficeTreeClient() {
  const router = useRouter();
  const t = useTranslations('dashboardPages.offices');
  // The offices `actions.cancel` fallback is untranslated ([TODO]); use the
  // canonical, fully-translated common cancel for the confirm dialog.
  const tCommon = useTranslations('common');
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
    maxDepth,
    level,
    levelExact,
    expandToLevel,
    expandSubtree,
    filter,
    setFilter,
    filteredIds,
    visibleRoots,
  } = useTreeState(flatOffices);

  // Open the first two levels on entry (once data first loads). The user adjusts
  // depth via the level control afterwards — the ref guard prevents re-applying
  // on later refetches (create/delete/move).
  const didInitialExpand = useRef(false);
  useEffect(() => {
    if (didInitialExpand.current || flatOffices.length === 0) return;
    didInitialExpand.current = true;
    expandToLevel(2); // open the first two levels by default — not the whole tree
  }, [flatOffices.length, expandToLevel]);

  // ── DnD state (pointer-based) ────────────────────────────────────────────────
  // Native HTML5 drag was unreliable here and conflicted with the row click that
  // opens the preview, so dragging is driven by pointer events instead.

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | 'root' | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);

  // Bookkeeping kept in refs so the global pointer listeners read fresh values
  // without having to re-subscribe on every render.
  const pointerDrag = useRef<{ id: string; startX: number; startY: number; dragging: boolean } | null>(null);
  const dropTargetRef = useRef<string | 'root' | null>(null);

  // ── Dialog state ──────────────────────────────────────────────────────────

  const [previewId, setPreviewId] = useState<string | null>(null);
  const [quickAddParentId, setQuickAddParentId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);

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
        return;
      }
      // Quick depth: digit keys set the level (clamped to maxDepth); 0 collapses.
      if (maxDepth > 0 && /^[0-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        expandToLevel(Math.min(Number(e.key), maxDepth));
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [maxDepth, expandToLevel]);

  // ── Mutations ──────────────────────────────────────────────────────────────

  const moveMutation = useMutation({
    mutationFn: ({ id, parentId }: { id: string; parentId: string | null }) =>
      moveOffice(id, parentId),
    onSuccess: (row) => {
      queryClient.invalidateQueries({ queryKey: ['office-tree'] });
      toast.success(t('tree.moveSuccess', { name: row.name ?? row.code }));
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

  // ── DnD handlers (pointer-based) ────────────────────────────────────────────

  // Before committing a move, check the office for active beneficiaries/users and
  // ask for confirmation when present (moving reparents everything under it).
  // Cancelling leaves the tree untouched.
  const commitMove = useCallback(
    async (id: string, parentId: string | null) => {
      let stats;
      try {
        stats = await getOfficeStats(id);
      } catch {
        // Stats unavailable (transient error) → don't block the move.
        moveMutation.mutate({ id, parentId });
        return;
      }
      if (stats.beneficiaryCount > 0 || stats.userCount > 0) {
        const office = flatOffices.find((o) => o.id === id);
        confirmDialog({
          group: OFFICE_MOVE_CONFIRM_GROUP,
          header: t('tree.moveConfirmHeader'),
          message: t('tree.moveConfirm', {
            name: office?.name ?? office?.code ?? id,
            beneficiaries: stats.beneficiaryCount,
            users: stats.userCount,
          }),
          icon: 'pi pi-exclamation-triangle',
          acceptLabel: t('tree.moveConfirmAccept'),
          rejectLabel: tCommon('cancel'),
          accept: () => moveMutation.mutate({ id, parentId }),
        });
        return;
      }
      moveMutation.mutate({ id, parentId });
    },
    [flatOffices, moveMutation, t, tCommon],
  );

  // Keep the latest commit fn in a ref so the global listeners (subscribed once)
  // always call the current closure.
  const commitRef = useRef(commitMove);
  commitRef.current = commitMove;

  const setDropTarget = useCallback((v: string | 'root' | null) => {
    dropTargetRef.current = v;
    setDropTargetId(v);
  }, []);

  // A row was pressed: just record the origin. We decide drag-vs-click on
  // pointer-up depending on whether the pointer moved past the threshold.
  const handlePointerDown = useCallback((e: React.PointerEvent, id: string) => {
    if (e.button !== 0) return; // left button only
    pointerDrag.current = { id, startX: e.clientX, startY: e.clientY, dragging: false };
  }, []);

  // Global pointer listeners — subscribed once; they no-op unless a row press is
  // in progress. A move past THRESHOLD promotes the press to a drag; releasing
  // without that movement is treated as a click and opens the preview.
  useEffect(() => {
    const THRESHOLD = 5;

    function resolveTargetAt(x: number, y: number, draggedId: string) {
      const el = document.elementFromPoint(x, y) as HTMLElement | null;
      const row = el?.closest('[data-office-id]') as HTMLElement | null;
      if (row) {
        const targetId = row.getAttribute('data-office-id');
        return targetId && targetId !== draggedId ? targetId : null;
      }
      return el?.closest('[data-office-dropzone="root"]') ? ('root' as const) : null;
    }

    function onMove(e: PointerEvent) {
      const st = pointerDrag.current;
      if (!st) return;
      if (!st.dragging) {
        if (Math.hypot(e.clientX - st.startX, e.clientY - st.startY) < THRESHOLD) return;
        st.dragging = true;
        setMoveError(null);
        setDraggingId(st.id);
      }
      setDropTarget(resolveTargetAt(e.clientX, e.clientY, st.id));
    }

    function onUp() {
      const st = pointerDrag.current;
      pointerDrag.current = null;
      if (!st) return;
      if (st.dragging) {
        const target = dropTargetRef.current;
        if (target === 'root') {
          commitRef.current(st.id, null);
        } else if (target && target !== st.id) {
          commitRef.current(st.id, target);
        }
      } else {
        // No meaningful movement → it was a click: open the preview.
        setPreviewId(st.id);
      }
      setDraggingId(null);
      setDropTarget(null);
    }

    function onCancel() {
      pointerDrag.current = null;
      setDraggingId(null);
      setDropTarget(null);
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [setDropTarget]);

  const dnd: TreeDnd = useMemo(
    () => ({
      draggingId,
      dropTargetId,
      onPointerDown: handlePointerDown,
      // The row whose move is in flight — drives the inline spinner.
      movingId: moveMutation.isPending ? (moveMutation.variables?.id ?? null) : null,
    }),
    [draggingId, dropTargetId, handlePointerDown, moveMutation.isPending, moveMutation.variables],
  );

  // ── Action handlers ────────────────────────────────────────────────────────

  const handleEdit = useCallback((id: string) => setEditId(id), []);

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
        maxDepth={maxDepth}
        level={level}
        levelExact={levelExact}
        onLevel={expandToLevel}
        searchRef={searchRef}
      />

      {/* ── Move/cycle error banner ────────────────────────────────────── */}
      {moveError && (
        <div style={{ ...styles.errorBanner, margin: '8px 12px 0' }}>
          {moveError}
        </div>
      )}

      {/* ── Root drop hint — only while dragging (contextual, not always-on) ── */}
      {draggingId !== null && (
        <div
          data-office-dropzone="root"
          style={{
            ...styles.rootZone,
            ...(dropTargetId === 'root' ? styles.rootZoneActive : {}),
          }}
        >
          {t('tree.dropToTopLevel')}
        </div>
      )}

      {/* ── Tree body ─────────────────────────────────────────────────────
          Marked as a root drop-zone: releasing a drag over empty body area
          (resolved via elementFromPoint, after rows are checked first) moves the
          node to the top level. */}
      <div className="tree-body" data-office-dropzone="root">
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
                onToggleSubtree={expandSubtree}
                onMenu={handleMenu}
                dnd={dnd}
              />
            ))}
          </div>
        )}
      </div>

      {/* ── Move confirmation (grouped so it only responds to our confirmDialog
          call — avoids collisions with the delete / app-wide ConfirmDialogs) ── */}
      <ConfirmDialog group={OFFICE_MOVE_CONFIRM_GROUP} pt={{ root: { className: 'g-confirm' } }} />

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

      {/* ── Edit dialog (controlled — replaces the former /edit route) ────── */}
      <OfficeEditDialog
        officeId={editId}
        onClose={() => setEditId(null)}
        onSaved={() => setEditId(null)}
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
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'var(--color-border, #e2e8f0)',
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
