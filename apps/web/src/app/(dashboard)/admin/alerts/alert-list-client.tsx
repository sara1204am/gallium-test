'use client';

// Alerts list — table/cards views, filters, bulk actions, CSV export, infinite
// scroll, and empty/loading/error states. Ported from the prototype's
// alerts-list.jsx (.g-* markup). Filters are sent to the server; pagination is
// cursor-based (8, then +8) via useInfiniteQuery + an IntersectionObserver
// sentinel. Sorting is applied client-side over the loaded rows.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { type InfiniteData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  type AlertListParams,
  type AlertRow,
  bulkDeleteAlerts,
  bulkMarkAlertsRead,
  deleteAlert,
  getAlert,
  listAlerts,
  markAlertRead,
  sendAlert,
} from '@/lib/api/alert';
import { useToast } from '@/context/ToastContext';
import { AlertForm } from '@/components/alerts/AlertForm';
import { AlertDetailBody } from '@/components/alerts/AlertDetailBody';
import { toFormInitialData } from '@/components/alerts/to-form-initial-data';
import {
  Checkbox,
  PriorityPill,
  Select,
  StatusTag,
  TypeTag,
  fmtDate,
  fmtDateTime,
  recipientSummary,
  relTime,
} from '@/components/alerts/primitives';
import { Icon } from '@/components/alerts/Icon';
import { type ConfirmState, ConfirmDialog, Modal } from './modals';

/** State-driven view: list, or an in-place modal for create / detail / edit. */
type View = { kind: 'list' } | { kind: 'create' } | { kind: 'detail'; id: string } | { kind: 'edit'; id: string };

/** One page of the alerts infinite query (for optimistic cache edits). */
type AlertsPage = Awaited<ReturnType<typeof listAlerts>>;

const PAGE_SIZE = 8;
const PUSH_KEY = 'ga10-alerts-push';

type ViewMode = 'table' | 'cards';
type StatusFilter = '' | 'draft' | 'sent';
type SortCol = 'title' | 'type' | 'priority' | 'status' | 'created';

interface Filters {
  type: string;
  priority: string;
  status: StatusFilter;
  search: string;
}
const EMPTY_FILTERS: Filters = { type: '', priority: '', status: '', search: '' };

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

function typeKey(type: number): 'message' | 'notification' | 'warning' | 'error' {
  return ({ 1: 'message', 2: 'notification', 3: 'warning', 4: 'error' } as const)[type as 1 | 2 | 3 | 4] ?? 'message';
}

export function AlertListClient() {
  const t = useTranslations('adminPages.alerts');
  const toast = useToast();
  const queryClient = useQueryClient();

  // In-place, state-driven create/detail/edit (no route navigation).
  const [route, setRoute] = useState<View>({ kind: 'list' });
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [formDirty, setFormDirty] = useState(false);

  const [view, setView] = useState<ViewMode>('table');
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const debouncedSearch = useDebounced(filters.search, 260);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [sort, setSort] = useState<{ col: SortCol | null; dir: 'asc' | 'desc' }>({ col: null, dir: 'asc' });
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushDismissed, setPushDismissed] = useState(false);

  const sentinelRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Restore push opt-in state from localStorage.
  useEffect(() => {
    const v = typeof window !== 'undefined' ? window.localStorage.getItem(PUSH_KEY) : null;
    if (v === 'enabled') setPushEnabled(true);
    else if (v === 'dismissed') setPushDismissed(true);
  }, []);

  // Server query params from the active filters.
  const queryParams: AlertListParams = useMemo(() => {
    const p: AlertListParams = { limit: PAGE_SIZE };
    if (filters.type) p.type = Number(filters.type);
    if (filters.priority) p.priority = Number(filters.priority);
    if (filters.status === 'draft') p.sent = false;
    if (filters.status === 'sent') p.sent = true;
    if (debouncedSearch) p.search = debouncedSearch;
    return p;
  }, [filters.type, filters.priority, filters.status, debouncedSearch]);

  const { data, isLoading, isError, error, fetchNextPage, hasNextPage, isFetchingNextPage, refetch } =
    useInfiniteQuery({
      queryKey: ['alerts', queryParams],
      queryFn: ({ pageParam }) => listAlerts({ ...queryParams, cursor: pageParam }),
      getNextPageParam: (last) => last.nextCursor ?? undefined,
      initialPageParam: undefined as string | undefined,
    });

  const rows: AlertRow[] = useMemo(() => data?.pages.flatMap((p) => p.rows) ?? [], [data]);

  const sorted = useMemo(() => {
    if (!sort.col) return rows;
    const m = sort.dir === 'asc' ? 1 : -1;
    const col = sort.col;
    return [...rows].sort((a, b) => {
      switch (col) {
        case 'title':
          return m * a.title.localeCompare(b.title);
        case 'type':
          return m * (a.type - b.type);
        case 'priority':
          return m * (a.priority - b.priority);
        case 'status':
          return m * (Number(a.sent) - Number(b.sent));
        case 'created':
          return m * (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        default:
          return 0;
      }
    });
  }, [rows, sort]);

  const shown = sorted.slice(0, visible);
  const hasMore = sorted.length > visible || hasNextPage;

  // Reset windowing when filters / view change.
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally re-runs only on filter/view change, not on setVisible identity
  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [queryParams, view]);

  // Prune selection to currently loaded rows.
  useEffect(() => {
    setSelected((prev) => {
      const ids = new Set(rows.map((r) => r.id));
      const next = new Set<string>();
      for (const id of prev) if (ids.has(id)) next.add(id);
      return next;
    });
  }, [rows]);

  // Infinite scroll: reveal more local rows, fetch the next page when needed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `view` re-attaches the observer to the new scroll container when switching table/cards
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    // Observe within the table/cards scroll container (the only scrolling region).
    const root = scrollRef.current;
    const obs = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        if (sorted.length > visible) {
          setVisible((v) => v + PAGE_SIZE);
        } else if (hasNextPage && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { threshold: 0.1, root },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [sorted.length, visible, hasNextPage, isFetchingNextPage, fetchNextPage, view]);

  function toggleSort(col: SortCol) {
    setSort((s) => (s.col === col ? { col, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { col, dir: 'asc' }));
    setVisible(PAGE_SIZE);
  }

  function toggleRow(id: string) {
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }
  function toggleAll() {
    setSelected((prev) => {
      const allShown = shown.length > 0 && shown.every((a) => prev.has(a.id));
      const n = new Set(prev);
      for (const a of shown) {
        if (allShown) n.delete(a.id);
        else n.add(a.id);
      }
      return n;
    });
  }
  function clearFilters() {
    setFilters(EMPTY_FILTERS);
  }
  function clearSelection() {
    setSelected(new Set());
  }

  const selCount = selected.size;
  const allSelected = shown.length > 0 && shown.every((a) => selected.has(a.id));
  const someSelected = selCount > 0 && !allSelected;
  const activeFilterCount = (['type', 'priority', 'status', 'search'] as const).filter((k) => filters[k]).length;

  // ── Mutations ─────────────────────────────────────────────────────────────
  // Optimistically drop ids from every cached ['alerts', *] page; returns the
  // prior snapshots so onError can roll back.
  function optimisticRemove(ids: Set<string>) {
    const snapshots = queryClient.getQueriesData<InfiniteData<AlertsPage>>({ queryKey: ['alerts'] });
    queryClient.setQueriesData<InfiniteData<AlertsPage>>({ queryKey: ['alerts'] }, (old) =>
      old ? { ...old, pages: old.pages.map((p) => ({ ...p, rows: p.rows.filter((r) => !ids.has(r.id)) })) } : old,
    );
    return snapshots;
  }
  function restoreSnapshots(snapshots: ReturnType<typeof optimisticRemove>) {
    for (const [key, data] of snapshots) queryClient.setQueryData(key, data);
  }

  const deleteMutation = useMutation({
    mutationFn: (vars: { id: string; title: string }) => deleteAlert(vars.id),
    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: ['alerts'] });
      const snapshots = optimisticRemove(new Set([vars.id]));
      setConfirm(null);
      // If the deleted alert is the one open in the detail modal, close it.
      setRoute((r) => (r.kind === 'detail' && r.id === vars.id ? { kind: 'list' } : r));
      return { snapshots };
    },
    onSuccess: (_d, vars) => {
      toast.success(t('toast.deleted'), t('toast.deletedDetail', { title: vars.title }));
    },
    onError: (e, _vars, ctx) => {
      if (ctx?.snapshots) restoreSnapshots(ctx.snapshots);
      toast.error(t('toast.deleteFailed'), e instanceof ApiError ? `${e.status} ${e.code}` : String(e));
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['alerts'] }),
  });
  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) => bulkDeleteAlerts(ids),
    onMutate: async (ids) => {
      await queryClient.cancelQueries({ queryKey: ['alerts'] });
      const snapshots = optimisticRemove(new Set(ids));
      setConfirm(null);
      clearSelection();
      return { snapshots };
    },
    onSuccess: (res) => {
      toast.success(t('toast.bulkDeleted', { count: res.deleted }));
    },
    onError: (e, _ids, ctx) => {
      if (ctx?.snapshots) restoreSnapshots(ctx.snapshots);
      toast.error(t('toast.bulkDeleteFailed'), e instanceof ApiError ? `${e.status} ${e.code}` : String(e));
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['alerts'] }),
  });
  const bulkReadMutation = useMutation({
    mutationFn: (ids: string[]) => bulkMarkAlertsRead(ids),
    onSuccess: (_d, ids) => {
      toast.success(t('toast.bulkMarkedRead', { count: ids.length }));
      clearSelection();
      void queryClient.invalidateQueries({ queryKey: ['alerts'] });
    },
    onError: (e) => toast.error(t('toast.bulkReadFailed'), e instanceof ApiError ? `${e.status} ${e.code}` : String(e)),
  });
  const sendMutation = useMutation({
    mutationFn: (id: string) => sendAlert(id),
    onSuccess: (_d, id) => {
      toast.success(t('toast.sent'));
      setConfirm(null);
      void queryClient.invalidateQueries({ queryKey: ['alert', id] });
      void queryClient.invalidateQueries({ queryKey: ['alerts'] });
    },
    onError: (e) => {
      setConfirm(null);
      toast.error(t('toast.sendFailed'), e instanceof ApiError ? `${e.status} ${e.code}` : String(e));
    },
  });
  const markReadMutation = useMutation({
    mutationFn: (id: string) => markAlertRead(id),
    onSuccess: (_d, id) => {
      toast.success(t('toast.markedRead'));
      void queryClient.invalidateQueries({ queryKey: ['alert', id] });
    },
    onError: (e) => toast.error(t('toast.markReadFailed'), e instanceof ApiError ? `${e.status} ${e.code}` : String(e)),
  });

  // ── Confirmations (single shared dialog) ───────────────────────────────────
  function confirmDeleteOne(a: AlertRow) {
    setConfirm({
      title: t('confirm.deleteTitle'),
      message: t('confirm.deleteMessage', { title: a.title }),
      tone: 'danger',
      confirmLabel: t('actions.delete'),
      icon: 'trash',
      onConfirm: () => deleteMutation.mutate({ id: a.id, title: a.title }),
    });
  }
  function confirmBulkDelete() {
    const ids = Array.from(selected);
    setConfirm({
      title: t('confirm.bulkDeleteTitle', { count: ids.length }),
      message: t('confirm.bulkDeleteMessage', { count: ids.length }),
      tone: 'danger',
      confirmLabel: t('actions.delete'),
      icon: 'trash',
      onConfirm: () => bulkDeleteMutation.mutate(ids),
    });
  }
  function confirmSend(a: AlertRow) {
    setConfirm({
      title: a.scheduledAt ? t('confirm.sendNowTitle') : t('confirm.sendTitle'),
      message: t('confirm.sendMessage', { title: a.title, count: a.recipients.length }),
      tone: 'primary',
      confirmLabel: t('actions.sendNow'),
      icon: 'send',
      onConfirm: () => sendMutation.mutate(a.id),
    });
  }

  // ── In-place navigation (with dirty guard for create/edit) ──────────────────
  function openCreate() {
    setRoute({ kind: 'create' });
  }
  function openDetail(a: AlertRow) {
    setRoute({ kind: 'detail', id: a.id });
  }
  function closeForm() {
    if (formDirty) {
      setConfirm({
        title: t('confirm.discardTitle'),
        message: t('confirm.discardMessage'),
        tone: 'danger',
        confirmLabel: t('confirm.discardConfirm'),
        icon: 'x',
        onConfirm: () => {
          setConfirm(null);
          setFormDirty(false);
          setRoute((r) => (r.kind === 'edit' ? { kind: 'detail', id: r.id } : { kind: 'list' }));
        },
      });
    } else {
      setRoute((r) => (r.kind === 'edit' ? { kind: 'detail', id: r.id } : { kind: 'list' }));
    }
  }

  // ── Push opt-in (UI only) ──────────────────────────────────────────────────
  function enablePush() {
    setPushEnabled(true);
    setPushDismissed(false);
    if (typeof window !== 'undefined') window.localStorage.setItem(PUSH_KEY, 'enabled');
    toast.success(t('push.enabledToast'), t('push.enabledToastDetail'));
  }
  function dismissPush() {
    setPushDismissed(true);
    if (typeof window !== 'undefined') window.localStorage.setItem(PUSH_KEY, 'dismissed');
  }

  // ── CSV export ──────────────────────────────────────────────────────────────
  function exportCsv() {
    const data = sorted.map((a) => ({
      [t('columns.title')]: a.title,
      [t('columns.type')]: t(`types.${typeKey(a.type)}` as 'types.message'),
      [t('columns.priority')]: t(`priority.${priorityKeyOf(a.priority)}` as 'priority.low'),
      [t('columns.assignedTo')]: assignedText(a),
      [t('columns.status')]: a.sent ? t('status.sent') : a.scheduledAt ? t('status.scheduled') : t('status.draft'),
      [t('columns.created')]: fmtDate(a.createdAt),
    }));
    const cols = Object.keys(data[0] ?? { [t('columns.title')]: '' });
    const esc = (v: unknown) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = [cols.join(','), ...data.map((r) => cols.map((c) => esc((r as Record<string, unknown>)[c])).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'alerts.csv';
    link.click();
    URL.revokeObjectURL(url);
    toast.success(t('export.ready'), t('export.readyDetail', { count: data.length }));
  }

  function assignedText(a: AlertRow): string {
    const s = recipientSummary(a.recipients);
    if (s.all) return t('recipientAll');
    return s.parts.map((p) => t(`assigned.${p.type}` as 'assigned.user', { count: p.count })).join(', ');
  }

  // Current alert for the detail/edit modal (shares the ['alert', id] cache with
  // AlertDetailBody so a single fetch drives both the body and the footer logic).
  const activeId = route.kind === 'detail' || route.kind === 'edit' ? route.id : undefined;
  const { data: activeAlert } = useQuery({
    queryKey: ['alert', activeId],
    queryFn: () => getAlert(activeId as string),
    enabled: !!activeId,
  });

  const errorText = isError
    ? error instanceof ApiError
      ? t('errors.withCode', { code: error.code })
      : error instanceof Error
        ? error.message
        : t('errors.unknown')
    : null;

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0 }}>
      {/* Page header — breadcrumb, title and the Create button (opens the
          in-place create modal; no route navigation). */}
      <div style={{ flex: '0 0 auto' }}>
        <div className="g-breadcrumb">
          {/* biome-ignore lint/a11y/useValidAnchor: non-navigating breadcrumb crumb, styled via .g-breadcrumb a to match the prototype */}
          <a>Gallium</a>
          <span className="sep">/</span>
          {/* biome-ignore lint/a11y/useValidAnchor: non-navigating breadcrumb crumb, styled via .g-breadcrumb a to match the prototype */}
          <a>{t('breadcrumbAdmin')}</a>
          <span className="sep">/</span>
          <span>{t('breadcrumb')}</span>
        </div>
        <div className="g-page-head">
          <div>
            <h1 className="g-page-title">{t('title')}</h1>
            <div className="g-page-sub">{t('subtitle')}</div>
          </div>
          <button type="button" className="g-btn g-btn-primary" onClick={openCreate}>
            <Icon name="plus" size={17} stroke={2.4} />
            {t('createAlert')}
          </button>
        </div>
        <hr className="g-divider" />
      </div>

      {/* Push opt-in banner */}
      {!pushDismissed && !pushEnabled && (
        <div className="g-banner">
          <div className="g-banner-ico">
            <Icon name="bell" size={20} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="g-banner-title">{t('push.title')}</div>
            <div className="g-banner-sub">{t('push.sub')}</div>
          </div>
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            <button type="button" className="g-btn g-btn-text g-btn-sm" onClick={dismissPush}>
              {t('push.notNow')}
            </button>
            <button type="button" className="g-btn g-btn-primary g-btn-sm" onClick={enablePush}>
              {t('push.enable')}
            </button>
          </span>
        </div>
      )}
      {pushEnabled && (
        <div className="g-banner" style={{ background: 'var(--g-success-bg)', borderColor: 'transparent' }}>
          <div className="g-banner-ico" style={{ background: 'var(--g-success)' }}>
            <Icon name="check" size={20} stroke={2.5} />
          </div>
          <div>
            <div className="g-banner-title">{t('push.enabledTitle')}</div>
            <div className="g-banner-sub">{t('push.enabledSub')}</div>
          </div>
          <button type="button" className="g-btn g-btn-text g-btn-sm" style={{ marginLeft: 'auto' }} onClick={dismissPush}>
            {t('push.manage')}
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="g-toolbar">
        <div className="g-field" style={{ flex: '0 1 260px' }}>
          <span className="g-input-icon">
            <Icon name="search" size={15} />
          </span>
          <input
            className="g-input g-input-search"
            placeholder={t('searchPlaceholder')}
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
          />
        </div>
        <Select value={filters.type} onChange={(v) => setFilters((f) => ({ ...f, type: v }))} ariaLabel={t('filter.type')}>
          <option value="">{t('allTypes')}</option>
          <option value="1">{t('types.message')}</option>
          <option value="2">{t('types.notification')}</option>
          <option value="3">{t('types.warning')}</option>
          <option value="4">{t('types.error')}</option>
        </Select>
        <Select value={filters.priority} onChange={(v) => setFilters((f) => ({ ...f, priority: v }))} ariaLabel={t('filter.priority')}>
          <option value="">{t('allPriorities')}</option>
          <option value="1">{t('priority.low')}</option>
          <option value="2">{t('priority.medium')}</option>
          <option value="3">{t('priority.high')}</option>
        </Select>
        <Select
          value={filters.status}
          onChange={(v) => setFilters((f) => ({ ...f, status: v as StatusFilter }))}
          ariaLabel={t('filter.status')}
        >
          <option value="">{t('allStatuses')}</option>
          <option value="draft">{t('status.draft')}</option>
          <option value="sent">{t('status.sent')}</option>
        </Select>
        {activeFilterCount > 0 && (
          <button type="button" className="g-btn g-btn-text g-btn-sm" onClick={clearFilters}>
            <Icon name="x" size={14} />
            {t('clearFilters')}
          </button>
        )}
        <span className="spacer" />
        <div className="g-segment g-hide-sm">
          <button type="button" className={view === 'table' ? 'active' : ''} onClick={() => setView('table')} title={t('viewTable')}>
            <Icon name="logs" size={15} />
            {t('viewTable')}
          </button>
          <button type="button" className={view === 'cards' ? 'active' : ''} onClick={() => setView('cards')} title={t('viewCards')}>
            <Icon name="catalogs" size={15} />
            {t('viewCards')}
          </button>
        </div>
        <ExportMenu
          onCsv={exportCsv}
          onPdf={() => toast.info(t('export.pdfTitle'), t('export.pdfDetail'))}
          disabled={sorted.length === 0}
        />
      </div>

      {/* Bulk bar */}
      {selCount > 0 && (
        <div className="g-bulkbar">
          <span className="count">{t('bulk.selected', { count: selCount })}</span>
          <button
            type="button"
            className="g-btn g-btn-secondary g-btn-sm"
            onClick={() => bulkReadMutation.mutate(Array.from(selected))}
            disabled={bulkReadMutation.isPending}
          >
            <Icon name="checkCircle" size={15} />
            {t('actions.markRead')}
          </button>
          <button
            type="button"
            className="g-btn g-btn-danger-soft g-btn-sm"
            onClick={confirmBulkDelete}
            disabled={bulkDeleteMutation.isPending}
          >
            <Icon name="trash" size={15} />
            {t('actions.delete')}
          </button>
          <button type="button" className="g-btn g-btn-text g-btn-sm" onClick={clearSelection}>
            {t('bulk.clear')}
          </button>
        </div>
      )}

      {/* Count line */}
      {!isLoading && !errorText && (
        <div style={{ fontSize: 13, color: 'var(--g-muted)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
          {t('alertCountLoaded', { count: sorted.length, more: hasNextPage ? '+' : '' })}
          {activeFilterCount > 0 && <span className="g-tag g-tag-outline">{t('filterCount', { count: activeFilterCount })}</span>}
        </div>
      )}

      {/* Body */}
      <div style={{ flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column', paddingBottom: 24 }}>
        {isLoading ? (
          <ListSkeleton view={view} />
        ) : errorText ? (
          <div className="g-error-box" style={{ alignItems: 'center' }}>
            <Icon name="alertTriangle" size={22} />
            <div style={{ flex: 1 }}>
              <div className="eb-title">{t('errors.loadTitle')}</div>
              <div className="eb-msg">{errorText}</div>
            </div>
            <button type="button" className="g-btn g-btn-secondary g-btn-sm" onClick={() => refetch()}>
              <Icon name="refresh" size={14} />
              {t('errors.retry')}
            </button>
          </div>
        ) : sorted.length === 0 ? (
          <div className="g-card g-empty">
            <div className="g-empty-ico">
              <Icon name={activeFilterCount > 0 ? 'search' : 'inbox'} size={28} />
            </div>
            <div className="g-empty-title">{activeFilterCount > 0 ? t('empty.filteredTitle') : t('empty.title')}</div>
            <div className="g-empty-sub">{activeFilterCount > 0 ? t('empty.filteredSub') : t('empty.sub')}</div>
            {activeFilterCount > 0 ? (
              <button type="button" className="g-btn g-btn-secondary" onClick={clearFilters}>
                <Icon name="x" size={15} />
                {t('clearFilters')}
              </button>
            ) : (
              <button type="button" className="g-btn g-btn-primary" onClick={openCreate}>
                <Icon name="plus" size={17} />
                {t('createAlert')}
              </button>
            )}
          </div>
        ) : view === 'cards' ? (
          <div ref={scrollRef} className="g-scroll" style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', paddingBottom: 8 }}>
            <div className="g-cards">
              {shown.map((a) => (
                <AlertCardView key={a.id} a={a} selected={selected.has(a.id)} onToggle={toggleRow} onOpen={openDetail} />
              ))}
            </div>
            {hasMore && <LoadMore ref={sentinelRef} label={t('loadingMore')} />}
          </div>
        ) : (
          <div className="g-table-wrap g-scroll" ref={scrollRef} style={{ flex: '1 1 0', minHeight: 0 }}>
            <table className="g-table">
              <thead>
                <tr>
                  <th className="col-check">
                    <Checkbox checked={allSelected} indeterminate={someSelected} onChange={toggleAll} ariaLabel={t('bulk.selectAll')} />
                  </th>
                  <SortableTh col="title" label={t('columns.title')} sort={sort} onSort={toggleSort} />
                  <SortableTh col="type" label={t('columns.type')} sort={sort} onSort={toggleSort} />
                  <SortableTh col="priority" label={t('columns.priority')} sort={sort} onSort={toggleSort} hide />
                  <th className="g-hide-sm">{t('columns.assignedTo')}</th>
                  <SortableTh col="status" label={t('columns.status')} sort={sort} onSort={toggleSort} />
                  <SortableTh col="created" label={t('columns.created')} sort={sort} onSort={toggleSort} hide />
                  <th className="col-actions">{t('columns.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((a) => (
                  <AlertRowView
                    key={a.id}
                    a={a}
                    selected={selected.has(a.id)}
                    onToggle={toggleRow}
                    onOpen={openDetail}
                    onDelete={confirmDeleteOne}
                    assignedText={assignedText}
                  />
                ))}
              </tbody>
            </table>
            {hasMore && <LoadMore ref={sentinelRef} label={t('loadingMore')} />}
          </div>
        )}
      </div>

      {/* Detail modal */}
      <Modal open={route.kind === 'detail'} onClose={() => setRoute({ kind: 'list' })} size="lg">
        <div className="g-modal-head">
          <span style={{ color: 'var(--g-primary)' }}>
            <Icon name="bell" size={18} />
          </span>
          <div style={{ minWidth: 0 }}>
            <div
              className="mh-title"
              style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 480 }}
            >
              {activeAlert?.title ?? t('detailTitle')}
            </div>
            <div className="mh-sub">{t('detailTitle')}</div>
          </div>
          <span className="mh-close">
            <button type="button" className="g-icon-btn" onClick={() => setRoute({ kind: 'list' })}>
              <Icon name="x" size={19} />
            </button>
          </span>
        </div>
        <div className="g-modal-body g-scroll">
          {activeId && <AlertDetailBody id={activeId} />}
        </div>
        <div className="g-modal-foot">
          <button type="button" className="g-btn g-btn-secondary g-btn-sm" onClick={() => setRoute({ kind: 'list' })}>
            {t('actions.close')}
          </button>
          <span className="spacer" />
          {activeAlert && !activeAlert.sent && (
            <button
              type="button"
              className="g-btn g-btn-secondary g-btn-sm"
              onClick={() => activeId && setRoute({ kind: 'edit', id: activeId })}
            >
              {t('actions.edit')}
            </button>
          )}
          <button
            type="button"
            className="g-btn g-btn-secondary g-btn-sm"
            onClick={() => activeId && markReadMutation.mutate(activeId)}
            disabled={markReadMutation.isPending}
          >
            {t('actions.markRead')}
          </button>
          {activeAlert && !activeAlert.sent && (
            <button
              type="button"
              className="g-btn g-btn-primary g-btn-sm"
              onClick={() => activeAlert && confirmSend(activeAlert)}
              disabled={sendMutation.isPending}
            >
              {t('actions.sendNow')}
            </button>
          )}
          <button
            type="button"
            className="g-btn g-btn-danger-soft g-btn-sm"
            onClick={() => activeAlert && confirmDeleteOne(activeAlert)}
            disabled={deleteMutation.isPending}
          >
            {t('actions.delete')}
          </button>
        </div>
      </Modal>

      {/* Create modal */}
      <Modal open={route.kind === 'create'} onClose={closeForm} dirty={formDirty} onDirtyClose={closeForm} size="lg">
        <div className="g-modal-head">
          <span style={{ color: 'var(--g-primary)' }}>
            <Icon name="plus" size={18} stroke={2.4} />
          </span>
          <div>
            <div className="mh-title">{t('createTitle')}</div>
            <div className="mh-sub">{t('createSub')}</div>
          </div>
          <span className="mh-close">
            <button type="button" className="g-icon-btn" onClick={closeForm}>
              <Icon name="x" size={19} />
            </button>
          </span>
        </div>
        <div className="g-modal-body g-scroll">
          {route.kind === 'create' && (
            <AlertForm
              mode="create"
              onDone={() => {
                setFormDirty(false);
                setRoute({ kind: 'list' });
              }}
              onCancel={closeForm}
              onDirtyChange={setFormDirty}
            />
          )}
        </div>
      </Modal>

      {/* Edit modal */}
      <Modal open={route.kind === 'edit'} onClose={closeForm} dirty={formDirty} onDirtyClose={closeForm} size="lg">
        <div className="g-modal-head">
          <span style={{ color: 'var(--g-primary)' }}>
            <Icon name="edit" size={17} />
          </span>
          <div>
            <div className="mh-title">{t('editTitle')}</div>
            <div className="mh-sub">{t('editSub')}</div>
          </div>
          <span className="mh-close">
            <button type="button" className="g-icon-btn" onClick={closeForm}>
              <Icon name="x" size={19} />
            </button>
          </span>
        </div>
        <div className="g-modal-body g-scroll">
          {route.kind === 'edit' && activeAlert && (
            <AlertForm
              mode="edit"
              initialData={toFormInitialData(activeAlert)}
              onDone={() => {
                setFormDirty(false);
                setRoute({ kind: 'detail', id: route.id });
              }}
              onCancel={closeForm}
              onDirtyChange={setFormDirty}
            />
          )}
        </div>
      </Modal>

      {/* Single shared confirm dialog */}
      <ConfirmDialog
        confirm={confirm}
        busy={deleteMutation.isPending || bulkDeleteMutation.isPending || sendMutation.isPending}
        cancelLabel={t('form.cancel')}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

function priorityKeyOf(p: number): 'low' | 'medium' | 'high' {
  return ({ 1: 'low', 2: 'medium', 3: 'high' } as const)[p as 1 | 2 | 3] ?? 'low';
}

// ─── Sub-components ─────────────────────────────────────────────────────────

function SortableTh({
  col,
  label,
  sort,
  onSort,
  hide,
}: {
  col: SortCol;
  label: string;
  sort: { col: SortCol | null; dir: 'asc' | 'desc' };
  onSort: (c: SortCol) => void;
  hide?: boolean;
}) {
  const active = sort.col === col;
  return (
    <th
      className={hide ? 'g-hide-sm' : ''}
      onClick={() => onSort(col)}
      style={{ cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
        {label}
        <span style={{ fontSize: 9, opacity: active ? 1 : 0.25, color: active ? 'var(--g-primary)' : 'inherit' }}>
          {active && sort.dir === 'desc' ? '▼' : '▲'}
        </span>
      </span>
    </th>
  );
}

function AssignedCell({ a, assignedText }: { a: AlertRow; assignedText: (a: AlertRow) => string }) {
  const s = recipientSummary(a.recipients);
  if (s.all) {
    return (
      <span className="g-tag g-tag-message" style={{ gap: 5 }}>
        <Icon name="broadcast" size={12} />
        {assignedText(a)}
      </span>
    );
  }
  return (
    <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
      {s.parts.map((p) => (
        <span key={p.type} className="g-tag g-tag-outline">
          {p.count} {p.type}
          {p.count > 1 ? 's' : ''}
        </span>
      ))}
    </span>
  );
}

function AlertRowView({
  a,
  selected,
  onToggle,
  onOpen,
  onDelete,
  assignedText,
}: {
  a: AlertRow;
  selected: boolean;
  onToggle: (id: string) => void;
  onOpen: (a: AlertRow) => void;
  onDelete: (a: AlertRow) => void;
  assignedText: (a: AlertRow) => string;
}) {
  const t = useTranslations('adminPages.alerts');
  return (
    <tr className={selected ? 'selected' : ''}>
      <td className="col-check">
        <Checkbox checked={selected} onChange={() => onToggle(a.id)} ariaLabel={t('bulk.selectRow', { title: a.title })} />
      </td>
      <td>
        <div className="g-cell-title" onClick={() => onOpen(a)}>
          {a.title}
        </div>
      </td>
      <td>
        <TypeTag type={a.type} label={t(`types.${typeKey(a.type)}` as 'types.message')} />
      </td>
      <td className="g-hide-sm">
        <PriorityPill priority={a.priority} label={t(`priority.${priorityKeyOf(a.priority)}` as 'priority.low')} />
      </td>
      <td className="g-hide-sm">
        <AssignedCell a={a} assignedText={assignedText} />
      </td>
      <td>
        {a.sent ? (
          <StatusTag sent label={t('status.sent')} />
        ) : a.scheduledAt ? (
          <span className="g-tag g-tag-draft" style={{ gap: 5 }}>
            <Icon name="clock" size={12} />
            {t('status.scheduled')}
          </span>
        ) : (
          <StatusTag sent={false} label={t('status.draft')} />
        )}
      </td>
      <td className="g-hide-sm g-cell-muted" title={fmtDateTime(a.createdAt)}>
        {relTime(a.createdAt)}
      </td>
      <td className="col-actions">
        <span className="g-row-actions">
          <button type="button" className="g-icon-btn" style={{ width: 30, height: 30 }} title={t('actions.view')} onClick={() => onOpen(a)}>
            <Icon name="eye" size={16} />
          </button>
          <button type="button" className="g-icon-btn" style={{ width: 30, height: 30 }} title={t('actions.delete')} onClick={() => onDelete(a)}>
            <Icon name="trash" size={16} />
          </button>
        </span>
      </td>
    </tr>
  );
}

function AlertCardView({
  a,
  selected,
  onToggle,
  onOpen,
}: {
  a: AlertRow;
  selected: boolean;
  onToggle: (id: string) => void;
  onOpen: (a: AlertRow) => void;
}) {
  const t = useTranslations('adminPages.alerts');
  const s = recipientSummary(a.recipients);
  return (
    <div className={`g-alert-card t-${typeKey(a.type)}${selected ? ' selected' : ''}`} onClick={() => onOpen(a)}>
      <div className="ac-check" onClick={(e) => e.stopPropagation()}>
        <Checkbox checked={selected} onChange={() => onToggle(a.id)} ariaLabel={t('bulk.selectRow', { title: a.title })} />
      </div>
      <div className="ac-head">
        <TypeTag type={a.type} label={t(`types.${typeKey(a.type)}` as 'types.message')} />
        {a.sent ? (
          <StatusTag sent label={t('status.sent')} />
        ) : a.scheduledAt ? (
          <span className="g-tag g-tag-draft" style={{ gap: 5 }}>
            <Icon name="clock" size={11} />
            {t('status.scheduled')}
          </span>
        ) : (
          <StatusTag sent={false} label={t('status.draft')} />
        )}
      </div>
      <div className="ac-title">{a.title}</div>
      <div className="ac-body">{a.content}</div>
      <div className="ac-foot">
        {s.all ? (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Icon name="broadcast" size={13} />
            {t('recipientAll')}
          </span>
        ) : (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Icon name="users" size={13} />
            {s.parts.map((p) => `${p.count} ${p.type}${p.count > 1 ? 's' : ''}`).join(', ')}
          </span>
        )}
        <span style={{ marginLeft: 'auto' }}>{relTime(a.createdAt)}</span>
      </div>
    </div>
  );
}

const LoadMore = function LoadMore({ ref, label }: { ref: React.Ref<HTMLDivElement>; label: string }) {
  return (
    <div
      ref={ref}
      style={{
        padding: 18,
        textAlign: 'center',
        color: 'var(--g-muted)',
        fontSize: 13,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
      }}
    >
      <span className="g-spinner" /> {label}
    </div>
  );
};

function ExportMenu({ onCsv, onPdf, disabled }: { onCsv: () => void; onPdf: () => void; disabled: boolean }) {
  const t = useTranslations('adminPages.alerts');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);
  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        type="button"
        className="g-btn g-btn-secondary g-btn-sm"
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        <Icon name="download" size={15} />
        {t('export.label')}
        <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <div className="g-menu" style={{ top: 'calc(100% + 6px)', right: 0, minWidth: 170 }} onClick={() => setOpen(false)}>
          <div className="g-menu-item" onClick={onCsv}>
            <span className="g-menu-ico">
              <Icon name="fileText" size={15} />
            </span>
            {t('export.csv')}
          </div>
          <div className="g-menu-item" onClick={onPdf}>
            <span className="g-menu-ico">
              <Icon name="file" size={15} />
            </span>
            {t('export.pdf')}
          </div>
        </div>
      )}
    </div>
  );
}

function ListSkeleton({ view }: { view: ViewMode }) {
  if (view === 'cards') {
    return (
      <div className="g-cards">
        {Array.from({ length: 6 }).map((_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton, never reordered
          <div className="g-alert-card" key={i} style={{ cursor: 'default' }}>
            <div className="g-skel" style={{ width: 90, height: 20, borderRadius: 6 }} />
            <div className="g-skel" style={{ width: '85%', height: 16, margin: '12px 0 8px' }} />
            <div className="g-skel" style={{ width: '100%', height: 12, marginBottom: 6 }} />
            <div className="g-skel" style={{ width: '60%', height: 12 }} />
            <div className="g-skel" style={{ width: '100%', height: 1, margin: '14px 0' }} />
            <div className="g-skel" style={{ width: 120, height: 12 }} />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="g-table-wrap">
      <table className="g-table">
        <tbody>
          {Array.from({ length: 7 }).map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton, never reordered
            <tr key={i}>
              <td className="col-check">
                <div className="g-skel" style={{ width: 18, height: 18 }} />
              </td>
              <td>
                <div className="g-skel" style={{ width: '70%', height: 14 }} />
              </td>
              <td>
                <div className="g-skel" style={{ width: 80, height: 22, borderRadius: 6 }} />
              </td>
              <td className="g-hide-sm">
                <div className="g-skel" style={{ width: 60, height: 14 }} />
              </td>
              <td className="g-hide-sm">
                <div className="g-skel" style={{ width: 90, height: 14 }} />
              </td>
              <td>
                <div className="g-skel" style={{ width: 56, height: 22, borderRadius: 6 }} />
              </td>
              <td className="g-hide-sm">
                <div className="g-skel" style={{ width: 70, height: 14 }} />
              </td>
              <td>
                <div className="g-skel" style={{ width: 60, height: 14, marginLeft: 'auto' }} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
