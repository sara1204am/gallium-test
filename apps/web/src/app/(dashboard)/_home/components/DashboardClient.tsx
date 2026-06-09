'use client';

// Dashboard Builder — KEYSTONE orchestrator.
//
// The client component that replaces the home page. It owns ALL builder state
// (active dashboard, view/edit mode, the modal state machine, mobile detection)
// and wires together the already-built hooks (collection CRUD + single-dashboard
// autosave), the grid, the tab strip, the page head, and every modal.
//
// Persistence is delegated: collection mutations go through useDashboards()'s
// create/delete/duplicate hooks; the active dashboard's layout/config/name edits
// go through useDashboard() which debounce-autosaves (PATCH) and exposes the
// `saveState` that drives the page-head indicator. CRUD feedback is surfaced via
// the app-wide ToastContext (top-right).
//
// Wave 5 will: wrap <DashboardTabs/> + the grid with dnd-kit (tab reorder +
// widget reorder → useReorderDashboards / setLayout), and wire the AddWidget
// modal's AI/community props (onGenerateAi / communityWidgets / onAddCommunity).

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Message } from 'primereact/message';
import {
  CATALOG_BY_TYPE,
  type AiWidgetSpec,
  type DashboardConfig,
  type DashboardDTO,
  type DashboardLayout,
  type WidgetInstance,
  type WidgetType,
} from '@ga10/shared';
import { useToast } from '@/context/ToastContext';
import {
  incrementUses,
  loadCommunity,
  shareWidget,
  type CommunityWidget,
} from '@/lib/dashboard/community-store';
import { useDashboard } from '../hooks/useDashboard';
import {
  useCreateDashboard,
  useDashboards,
  useDeleteDashboard,
  useDuplicateDashboard,
  useReorderDashboards,
} from '../hooks/useDashboards';
import { DashboardGrid } from './DashboardGrid';
import { DashboardTabs, type TabMenuAction } from './DashboardTabs';
import { PageHead, type DashboardMode } from './PageHead';
import { AddWidgetModal } from './modals/AddWidgetModal';
import { AiWidgetModal } from './modals/AiWidgetModal';
import { DashboardConfigModal } from './modals/DashboardConfigModal';
import { DashboardFormModal, type DashboardFormValues } from './modals/DashboardFormModal';
import { DeleteConfirmModal } from './modals/DeleteConfirmModal';
import { WidgetConfigModal } from './modals/WidgetConfigModal';

import '../dashboard.css';

/** The modal state machine — exactly one modal (or none) is open at a time. */
type ModalState =
  | null
  | { kind: 'add' }
  | { kind: 'configWidget'; widget: WidgetInstance }
  | { kind: 'deleteWidget'; widget: WidgetInstance }
  | { kind: 'dashboardForm'; mode: 'create' | 'edit'; dashboard?: DashboardDTO }
  | { kind: 'dashboardConfig' }
  | { kind: 'deleteDashboard'; dashboard: DashboardDTO }
  | { kind: 'aiWidget' };

/** Mint a fresh widget instance from a catalog type. */
function materializeWidget(
  type: WidgetType,
  defaultSize: DashboardConfig['defaultSize'],
): WidgetInstance {
  const catalog = CATALOG_BY_TYPE[type];
  return {
    id: crypto.randomUUID(),
    type,
    size: catalog?.defaultSize ?? defaultSize ?? 'M',
    title: '',
    config: {},
  };
}

export function DashboardClient(): React.JSX.Element {
  const t = useTranslations('dashboardPages.builder');
  const toast = useToast();

  // ─── Collection + active dashboard ────────────────────────────────────────
  const dashboardsQuery = useDashboards();
  const dashboards = useMemo(() => dashboardsQuery.data ?? [], [dashboardsQuery.data]);

  const [activeId, setActiveId] = useState<string | undefined>(undefined);

  // Default the active dashboard to the default (or first) once the list loads.
  useEffect(() => {
    if (dashboards.length === 0) return;
    if (activeId && dashboards.some((d) => d.id === activeId)) return;
    const fallback = dashboards.find((d) => d.isDefault) ?? dashboards[0];
    setActiveId(fallback?.id);
  }, [dashboards, activeId]);

  const { dashboard: active, setLayout, setConfig, rename, saveState } = useDashboard(activeId);

  // ─── Mode + mobile ────────────────────────────────────────────────────────
  const [mode, setMode] = useState<DashboardMode>('view');
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia('(max-width: 920px)');
    const apply = () => setMobile(mql.matches);
    apply();
    mql.addEventListener('change', apply);
    return () => mql.removeEventListener('change', apply);
  }, []);

  // Mobile forces view mode (single column + view-only banner).
  const view = mode === 'view' || mobile;

  // ─── Modal state machine ──────────────────────────────────────────────────
  const [modal, setModal] = useState<ModalState>(null);
  const closeModal = () => setModal(null);

  // ─── Community shared-widget catalog (localStorage-backed) ────────────────
  const [community, setCommunity] = useState<CommunityWidget[]>([]);
  useEffect(() => {
    setCommunity(loadCommunity());
  }, []);

  // ─── Collection mutations ─────────────────────────────────────────────────
  const createDashboard = useCreateDashboard();
  const deleteDashboard = useDeleteDashboard();
  const duplicateDashboard = useDuplicateDashboard();
  const reorderDashboards = useReorderDashboards();

  // ─── Grid callbacks ───────────────────────────────────────────────────────
  const onConfigure = (widget: WidgetInstance, intent: 'config' | 'delete') => {
    setModal(
      intent === 'delete'
        ? { kind: 'deleteWidget', widget }
        : { kind: 'configWidget', widget },
    );
  };

  const onWidgetChange = (layout: DashboardLayout, label: string) => {
    setLayout(layout);
    // The grid emits a short verb label ("Duplicated" / "Resized"); surface it.
    toast.success(label, t('toasts.layoutUpdated'));
  };

  const onGridToast = (title: string, message: string, tone: 'info' | 'success' | 'error') => {
    toast[tone](title, message);
  };

  // ─── Add-widget flow ──────────────────────────────────────────────────────
  const onAddWidget = (type: WidgetType) => {
    if (!active) return;
    const widget = materializeWidget(type, active.config.defaultSize);
    setLayout([...active.layout, widget]);
    closeModal();
    toast.success(t('toasts.widgetAdded'), CATALOG_BY_TYPE[type]?.name ?? type);
  };

  // A custom widget keys off its community `sourceId` (so a re-add shows
  // "Added"); built-in widgets key off their `type` (prototype page.jsx ~239).
  const existingKeys = useMemo(
    () =>
      new Set<string>(
        (active?.layout ?? []).map((w) =>
          w.type === 'custom'
            ? ((w.config as { sourceId?: string }).sourceId ?? w.id)
            : w.type,
        ),
      ),
    [active?.layout],
  );

  // ─── Community add (materialize a custom widget from a shared spec) ────────
  const onAddCommunity = (cw: CommunityWidget): void => {
    if (!active) return;
    const widget: WidgetInstance = {
      id: crypto.randomUUID(),
      type: 'custom',
      title: cw.name,
      size: 'M',
      config: { spec: cw.spec, ai: true, sourceId: cw.id },
    };
    setLayout([...active.layout, widget]);
    setCommunity(incrementUses(cw.id));
    closeModal();
    toast.success(t('toasts.widgetAdded'), cw.name);
  };

  // ─── AI add (the AiWidgetModal already materialized the WidgetInstance) ────
  const onAddAiWidget = (widget: WidgetInstance, share: boolean): void => {
    if (!active) return;
    setLayout([...active.layout, widget]);
    const spec = (widget.config as { spec?: AiWidgetSpec }).spec;
    if (share && spec) {
      shareWidget(spec, t('ai.shareAuthor'));
      setCommunity(loadCommunity());
    }
    closeModal();
    toast.success(
      share ? t('toasts.widgetCreatedShared') : t('toasts.widgetCreated'),
      widget.title ?? spec?.title,
    );
  };

  // ─── Configure / delete widget ────────────────────────────────────────────
  const onSaveWidget = (updated: WidgetInstance) => {
    if (!active) return;
    setLayout(active.layout.map((w) => (w.id === updated.id ? updated : w)));
    closeModal();
    toast.success(t('toasts.widgetSaved'));
  };

  const onDeleteWidget = (widget: WidgetInstance) => {
    if (!active) return;
    setLayout(active.layout.filter((w) => w.id !== widget.id));
    closeModal();
    toast.success(t('toasts.widgetRemoved'));
  };

  // ─── Dashboard CRUD ───────────────────────────────────────────────────────
  const onDashboardSubmit = (values: DashboardFormValues) => {
    const current = modal;
    if (current?.kind !== 'dashboardForm') return;

    if (current.mode === 'edit' && current.dashboard) {
      // Rename autosaves through useDashboard when editing the ACTIVE dashboard;
      // otherwise patch via the collection cache is out of scope — edit is only
      // offered for the active dashboard's tab in practice.
      rename(values.name, values.icon ?? undefined);
      closeModal();
      toast.success(t('toasts.dashboardSaved'));
      return;
    }

    createDashboard.mutate(
      {
        name: values.name,
        ...(values.icon ? { icon: values.icon } : {}),
        ...(values.template ? { template: values.template } : {}),
      },
      {
        onSuccess: (created) => {
          setActiveId(created.id);
          // A blank dashboard drops straight into edit mode for immediate setup.
          setMode(values.template === 'blank' ? 'edit' : 'view');
          closeModal();
          toast.success(t('toasts.dashboardCreated'), created.name);
        },
        onError: () => toast.error(t('toasts.dashboardCreateFailed')),
      },
    );
  };

  const onDuplicate = (dashboard: DashboardDTO) => {
    duplicateDashboard.mutate(dashboard.id, {
      onSuccess: (created) => {
        setActiveId(created.id);
        toast.success(t('toasts.dashboardDuplicated'), created.name);
      },
      onError: () => toast.error(t('toasts.dashboardDuplicateFailed')),
    });
  };

  const onDeleteDashboard = (dashboard: DashboardDTO) => {
    if (dashboard.isDefault) {
      closeModal();
      return;
    }
    deleteDashboard.mutate(dashboard.id, {
      onSuccess: () => {
        if (activeId === dashboard.id) {
          const fallback = dashboards.find((d) => d.isDefault && d.id !== dashboard.id);
          setActiveId(fallback?.id);
        }
        closeModal();
        toast.success(t('toasts.dashboardDeleted'));
      },
      onError: () => toast.error(t('toasts.dashboardDeleteFailed')),
    });
  };

  // ─── Tab menu dispatch ────────────────────────────────────────────────────
  const onTabMenu = (action: TabMenuAction, dashboard: DashboardDTO) => {
    if (action === 'edit') setModal({ kind: 'dashboardForm', mode: 'edit', dashboard });
    else if (action === 'duplicate') onDuplicate(dashboard);
    else if (action === 'delete') setModal({ kind: 'deleteDashboard', dashboard });
  };

  const onTabRename = (id: string, name: string) => {
    if (id === activeId) {
      rename(name);
    }
    // Renaming a non-active tab is a no-op until Wave 5 adds per-id patching;
    // in practice the inline rename is only reachable on the active tab.
  };

  // ─── Dashboard settings ───────────────────────────────────────────────────
  const onSaveConfig = (config: DashboardConfig) => {
    setConfig(config);
    closeModal();
    toast.success(t('toasts.layoutApplied'));
  };

  // ─── Loading / error ──────────────────────────────────────────────────────
  if (dashboardsQuery.isLoading) {
    return (
      <div className="dashb page" data-screen-label="Dashboard">
        <div className="empty-dash" style={{ marginTop: 40 }}>
          <i className="pi pi-spin pi-spinner" />
          <p>{t('states.loading')}</p>
        </div>
      </div>
    );
  }

  if (dashboardsQuery.isError) {
    return (
      <div className="dashb page" data-screen-label="Dashboard">
        <div className="empty-dash" style={{ marginTop: 40 }}>
          <i className="pi pi-exclamation-triangle" />
          <h3>{t('states.errorTitle')}</h3>
          <p>{t('states.errorSub')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="dashb page" data-screen-label={mobile ? 'Dashboard (mobile)' : 'Dashboard'}>
      <PageHead
        mode={mode}
        mobile={mobile}
        saveState={saveState}
        onModeChange={setMode}
        onAddWidget={() => setModal({ kind: 'add' })}
        onOpenSettings={() => setModal({ kind: 'dashboardConfig' })}
      />

      {mobile && (
        <div style={{ marginBottom: 12 }}>
          <Message
            severity="info"
            icon="pi pi-eye"
            className="gbanner"
            text={t('mobileBanner')}
          />
        </div>
      )}

      <DashboardTabs
        dashboards={dashboards}
        activeId={active?.id}
        mobile={mobile}
        onSelect={setActiveId}
        onAdd={() => setModal({ kind: 'dashboardForm', mode: 'create' })}
        onMenu={onTabMenu}
        onRename={onTabRename}
        onReorder={(ids) => reorderDashboards.mutate(ids)}
      />

      {active && (
        <DashboardGrid
          dashboard={active}
          view={view}
          mobile={mobile}
          onConfigure={onConfigure}
          onAddWidget={() => setModal({ kind: 'add' })}
          onWidgetChange={onWidgetChange}
          onToast={onGridToast}
        />
      )}

      {/* ─── Modals ─────────────────────────────────────────────────────── */}
      <AddWidgetModal
        visible={modal?.kind === 'add'}
        onHide={closeModal}
        onAdd={onAddWidget}
        existingKeys={existingKeys}
        onGenerateAi={() => setModal({ kind: 'aiWidget' })}
        communityWidgets={community}
        onAddCommunity={onAddCommunity}
      />

      <AiWidgetModal
        visible={modal?.kind === 'aiWidget'}
        onHide={closeModal}
        onAdd={onAddAiWidget}
        defaultSize={active?.config.defaultSize ?? 'M'}
      />

      {modal?.kind === 'configWidget' && (
        <WidgetConfigModal
          visible
          onHide={closeModal}
          widget={modal.widget}
          onSave={onSaveWidget}
        />
      )}

      {modal?.kind === 'deleteWidget' && (
        <DeleteConfirmModal
          visible
          onHide={closeModal}
          title={t('deleteWidget.title')}
          message={t('deleteWidget.message')}
          confirmLabel={t('deleteWidget.confirm')}
          onConfirm={() => onDeleteWidget(modal.widget)}
        />
      )}

      {modal?.kind === 'dashboardForm' && (
        <DashboardFormModal
          visible
          onHide={closeModal}
          mode={modal.mode}
          initial={
            modal.dashboard
              ? { name: modal.dashboard.name, icon: modal.dashboard.icon ?? null }
              : undefined
          }
          onSubmit={onDashboardSubmit}
        />
      )}

      {active && (
        <DashboardConfigModal
          visible={modal?.kind === 'dashboardConfig'}
          onHide={closeModal}
          config={active.config}
          onSave={onSaveConfig}
        />
      )}

      {modal?.kind === 'deleteDashboard' && (
        <DeleteConfirmModal
          visible
          onHide={closeModal}
          title={t('deleteDashboard.title')}
          message={
            modal.dashboard.isDefault
              ? t('deleteDashboard.blockedMessage')
              : t('deleteDashboard.message', { name: modal.dashboard.name })
          }
          confirmLabel={t('deleteDashboard.confirm')}
          blocked={modal.dashboard.isDefault}
          onConfirm={() => onDeleteDashboard(modal.dashboard)}
        />
      )}
    </div>
  );
}
