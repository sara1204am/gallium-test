'use client';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import dynamic from 'next/dynamic';
import { DataTable, type DataTableFilterMeta } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { FilterMatchMode } from 'primereact/api';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { GenerateReportDialog } from '@/components/reports/viewer/GenerateReportDialog';
import { TemplateActivityDialog } from '@/components/reports/viewer/TemplateActivityDialog';
import { ReportsTableShell } from '@/components/reports/ReportsTableShell';
import { EmptyState } from '@/components/portal/ui/EmptyState';
import { LazyTemplateThumbnail } from '@/components/reports/LazyTemplateThumbnail';
import { formatTemplateVersion } from '@/components/reports/format-version';
import NewTemplateButton from './NewTemplateButton';

const WizardModal = dynamic(() => import('@/components/reports/wizard/WizardModal'), { ssr: false });

type LifecycleStatus = 'draft' | 'in_review' | 'published' | 'deprecated';
type LifecycleAction = 'submit_review' | 'approve' | 'reject' | 'deprecate' | 'restore';

interface TemplateRow {
  id: string;
  name: string;
  slug: string;
  version: string;
  category: string | null;
  isPublished: boolean;
  lifecycleStatus: string;
  createdAt: Date;
  versions: { id: string }[];
  // BL-05: true when this imported copy's marketplace source has changed.
  updateAvailable?: boolean;
}

interface Props {
  templates: TemplateRow[];
}

// Status → PrimeReact Tag severity + i18n label key.
const STATUS_META: Record<LifecycleStatus, { severity: 'warning' | 'info' | 'success' | 'danger'; key: string; icon?: string }> = {
  draft: { severity: 'warning', key: 'draft' },
  in_review: { severity: 'info', key: 'inReview', icon: 'pi pi-clock' },
  published: { severity: 'success', key: 'published', icon: 'pi pi-check-circle' },
  deprecated: { severity: 'danger', key: 'deprecated', icon: 'pi pi-ban' },
};

// Own confirm group so confirmDialog() targets ONLY this scoped <ConfirmDialog>,
// not the bare app-wide ones (e.g. the BugReporter panel) — otherwise the
// unscoped call renders in every mounted instance and shows two dialogs.
const TEMPLATES_CONFIRM_GROUP = 'reports-templates-confirm';

function readCsrf(): string | undefined {
  return document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith('ga10_csrf='))
    ?.split('=')[1];
}

export default function TemplatesTable({ templates }: Props) {
  const t = useTranslations('reports.templates');
  const tRoot = useTranslations('reports');
  const router = useRouter();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [transitioningId, setTransitioningId] = useState<string | null>(null);
  // Row whose "Edit" is navigating to the (heavy) designer route — shows a spinner
  // on that button so the click gives immediate feedback during navigation.
  const [navigatingId, setNavigatingId] = useState<string | null>(null);
  // Template being generated via the on-demand param dialog.
  const [genFor, setGenFor] = useState<TemplateRow | null>(null);
  // Template whose generation/signature activity log is open.
  const [activityFor, setActivityFor] = useState<TemplateRow | null>(null);
  // Create-report wizard (same modal as the hub's "Create report").
  const [wizardOpen, setWizardOpen] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [filters, setFilters] = useState<DataTableFilterMeta>({
    global: { value: null, matchMode: FilterMatchMode.CONTAINS },
  });
  const STATUS_OPTIONS = [
    { label: t('draft'), value: 'draft' },
    { label: t('inReview'), value: 'in_review' },
    { label: t('published'), value: 'published' },
    { label: t('deprecated'), value: 'deprecated' },
  ];
  const rows = statusFilter ? templates.filter((tp) => tp.lifecycleStatus === statusFilter) : templates;

  // True while ANY row action is in flight. We lock every button across the table
  // until it resolves, so the user can't fire a second action (e.g. approve another
  // row) before the first completes — the list re-fetches on success.
  const anyBusy = deletingId !== null || togglingId !== null || transitioningId !== null || navigatingId !== null;

  async function handleTogglePublish(tmpl: TemplateRow) {
    setTogglingId(tmpl.id);
    try {
      const csrf = readCsrf();
      const res = await fetch(`/api/reports/templates/${tmpl.id}/publish`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
        },
        body: JSON.stringify({ isPublished: !tmpl.isPublished }),
      });
      if (!res.ok) throw new Error('Error');
      router.refresh();
    } catch {
      alert(t('publishError'));
    } finally {
      setTogglingId(null);
    }
  }

  async function handleLifecycle(tmpl: TemplateRow, action: LifecycleAction) {
    setTransitioningId(tmpl.id);
    try {
      const csrf = readCsrf();
      const res = await fetch(`/api/reports/templates/${tmpl.id}/lifecycle`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
        },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) throw new Error('Error');
      router.refresh();
    } catch {
      alert(t('transitionError'));
    } finally {
      setTransitioningId(null);
    }
  }

  async function runSourceSync(tmpl: TemplateRow, action: 'sync' | 'ignore') {
    setTransitioningId(tmpl.id);
    try {
      const csrf = readCsrf();
      const res = await fetch(`/api/reports/templates/${tmpl.id}/source-sync`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
        },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) throw new Error('Error');
      router.refresh();
    } catch {
      alert(t('transitionError'));
    } finally {
      setTransitioningId(null);
    }
  }

  function handleSourceSync(tmpl: TemplateRow, action: 'sync' | 'ignore') {
    if (action === 'ignore') {
      runSourceSync(tmpl, 'ignore');
      return;
    }
    // Sync is destructive to local edits → confirm first (D6).
    confirmDialog({
      group: TEMPLATES_CONFIRM_GROUP,
      message: t('syncConfirm'),
      header: t('sync'),
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: t('sync'),
      rejectLabel: t('reject'),
      accept: () => runSourceSync(tmpl, 'sync'),
    });
  }

  function handleDelete(tmpl: TemplateRow) {
    confirmDialog({
      group: TEMPLATES_CONFIRM_GROUP,
      message: t('deleteConfirm', { name: tmpl.name }),
      header: t('deleteHeader'),
      icon: 'pi pi-exclamation-triangle',
      acceptClassName: 'p-button-danger',
      acceptLabel: t('deleteLabel'),
      rejectLabel: t('cancel'),
      accept: async () => {
        setDeletingId(tmpl.id);
        try {
          const csrf = readCsrf();

          const res = await fetch(`/api/reports/templates/${tmpl.id}`, {
            method: 'DELETE',
            headers: csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {},
          });
          if (!res.ok) throw new Error('delete_failed');
          router.refresh();
        } catch {
          // surface error minimally — user can retry
          alert(t('deleteError'));
        } finally {
          setDeletingId(null);
        }
      },
    });
  }

  // ── Column body templates ───────────────────────────────────────────────
  const nameBody = (tmpl: TemplateRow) => (
    <div className="flex items-center gap-2 font-medium">
      <span
        className="shrink-0 overflow-hidden rounded border border-[var(--color-border)]"
        style={{ width: 30, lineHeight: 0 }}
      >
        <LazyTemplateThumbnail templateId={tmpl.id} width={30} />
      </span>
      <span>{tmpl.name}</span>
    </div>
  );

  const versionBody = (tmpl: TemplateRow) => (
    <span className="inline-block rounded-full bg-[var(--color-surface-raised)] px-2 py-0.5 text-xs font-medium text-[var(--color-fg)]">
      v{formatTemplateVersion(tmpl.version)}
    </span>
  );

  const categoryBody = (tmpl: TemplateRow) => (
    <span className="text-xs">{tmpl.category ?? '—'}</span>
  );

  const statusBody = (tmpl: TemplateRow) => {
    const status = STATUS_META[tmpl.lifecycleStatus as LifecycleStatus] ?? STATUS_META.draft;
    return (
      <div className="flex items-center gap-1">
        <Tag value={t(status.key)} severity={status.severity} rounded icon={status.icon} className="px-2" />
        {tmpl.updateAvailable && (
          <Tag value={t('updateAvailable')} severity="info" rounded icon="pi pi-arrow-circle-down" className="px-2" />
        )}
      </div>
    );
  };

  const updatedBody = (tmpl: TemplateRow) => (
    <span className="text-xs text-[var(--color-muted)]">{new Date(tmpl.createdAt).toLocaleDateString()}</span>
  );

  const actionsBody = (tmpl: TemplateRow) => {
    const busy = transitioningId === tmpl.id;
    return (
      <div className="flex items-center gap-2">
        <Link
          href={`/reports/designer/${tmpl.id}`}
          onClick={() => setNavigatingId(tmpl.id)}
          aria-disabled={anyBusy}
          tabIndex={anyBusy ? -1 : undefined}
          style={anyBusy ? { pointerEvents: 'none' } : undefined}
        >
          <Button label={t('edit')} icon="pi pi-file-edit" size="small" outlined loading={navigatingId === tmpl.id} disabled={anyBusy} />
        </Link>

        {/* On-demand generation with a parameter prompt — available for
            published templates AND the user's own drafts. */}
        <div className="scale-90 origin-left">
          <Button
            type="button"
            label={t('generate')}
            icon="pi pi-file-pdf"
            size="small"
            disabled={anyBusy}
            onClick={() => setGenFor(tmpl)}
          />
        </div>

        {/* Generation + signature activity log */}
        <Button
          type="button"
          icon="pi pi-history"
          size="small"
          severity="secondary"
          text
          disabled={anyBusy}
          onClick={() => setActivityFor(tmpl)}
          tooltip={t('activity.open')}
        />

        {/* draft → send to review (author) or direct publish (report:publish) */}
        {tmpl.lifecycleStatus === 'draft' && (
          <>
            <Button
              icon="pi pi-send"
              size="small"
              severity="info"
              text
              loading={busy}
              disabled={anyBusy}
              onClick={() => handleLifecycle(tmpl, 'submit_review')}
              tooltip={t('submitReview')}
            />
            <Button
              icon="pi pi-cloud-upload"
              size="small"
              severity="success"
              text
              loading={togglingId === tmpl.id}
              disabled={anyBusy}
              onClick={() => handleTogglePublish(tmpl)}
              tooltip={t('publish')}
            />
          </>
        )}

        {/* in_review → approve / reject (report:publish) */}
        {tmpl.lifecycleStatus === 'in_review' && (
          <>
            <Button
              icon="pi pi-check"
              size="small"
              severity="success"
              text
              loading={busy}
              disabled={anyBusy}
              onClick={() => handleLifecycle(tmpl, 'approve')}
              tooltip={t('approve')}
            />
            <Button
              icon="pi pi-times"
              size="small"
              severity="warning"
              text
              loading={busy}
              disabled={anyBusy}
              onClick={() => handleLifecycle(tmpl, 'reject')}
              tooltip={t('reject')}
            />
          </>
        )}

        {/* published → deprecate (D3: retiro correcto; sin 'despublicar'
            para no romper consumidores por accidente) */}
        {tmpl.lifecycleStatus === 'published' && (
          <Button
            icon="pi pi-ban"
            size="small"
            severity="danger"
            text
            loading={busy}
            disabled={anyBusy}
            onClick={() => handleLifecycle(tmpl, 'deprecate')}
            tooltip={t('deprecate')}
          />
        )}

        {/* deprecated → restore (report:publish) */}
        {tmpl.lifecycleStatus === 'deprecated' && (
          <Button
            icon="pi pi-refresh"
            size="small"
            severity="success"
            text
            loading={busy}
            disabled={anyBusy}
            onClick={() => handleLifecycle(tmpl, 'restore')}
            tooltip={t('restore')}
          />
        )}

        {/* BL-05: source updated → sync (pull) or ignore */}
        {tmpl.updateAvailable && (
          <>
            <Button
              icon="pi pi-arrow-circle-down"
              size="small"
              severity="info"
              text
              loading={busy}
              disabled={anyBusy}
              onClick={() => handleSourceSync(tmpl, 'sync')}
              tooltip={t('sync')}
            />
            <Button
              icon="pi pi-bell-slash"
              size="small"
              severity="secondary"
              text
              loading={busy}
              disabled={anyBusy}
              onClick={() => handleSourceSync(tmpl, 'ignore')}
              tooltip={t('ignoreUpdate')}
            />
          </>
        )}

        <Button
          icon="pi pi-trash"
          size="small"
          severity="danger"
          text
          loading={deletingId === tmpl.id}
          disabled={anyBusy}
          onClick={() => handleDelete(tmpl)}
          title={t('deleteHeader')}
        />
      </div>
    );
  };

  const header = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <InputText
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setFilters({ global: { value: e.target.value, matchMode: FilterMatchMode.CONTAINS } });
        }}
        placeholder={tRoot('searchPlaceholder')}
        className="p-inputtext-sm"
        style={{ width: 260 }}
      />
      <Dropdown
        value={statusFilter}
        options={STATUS_OPTIONS}
        onChange={(e) => setStatusFilter(e.value ?? null)}
        placeholder={t('columns.status')}
        showClear
        className="p-inputtext-sm"
      />
    </div>
  );

  return (
    <>
      <ConfirmDialog group={TEMPLATES_CONFIRM_GROUP} pt={{ root: { className: 'g-confirm' } }} />
      <WizardModal open={wizardOpen} onClose={() => setWizardOpen(false)} />
      {genFor && (
        <GenerateReportDialog
          templateId={genFor.id}
          templateName={genFor.name}
          visible={!!genFor}
          onHide={() => setGenFor(null)}
        />
      )}
      {activityFor && (
        <TemplateActivityDialog
          templateId={activityFor.id}
          templateName={activityFor.name}
          visible={!!activityFor}
          onHide={() => setActivityFor(null)}
        />
      )}
      {templates.length === 0 ? (
        <EmptyState
          icon="file"
          title={t('emptyTitle')}
          desc={t('emptyDesc')}
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              {/* Primary CTA — create a template from scratch. */}
              <NewTemplateButton />
              {/* Secondary CTA — guided wizard. */}
              <Button
                label={t('emptyWizard')}
                icon="pi pi-compass"
                severity="secondary"
                outlined
                onClick={() => setWizardOpen(true)}
              />
            </div>
          }
        />
      ) : (
        <ReportsTableShell>
          <DataTable
            value={rows}
            dataKey="id"
            size="small"
            rowHover
            removableSort
            paginator
            rows={10}
            filters={filters}
            globalFilterFields={['name', 'category', 'lifecycleStatus']}
            header={header}
          >
            <Column field="name" header={t('columns.name')} sortable body={nameBody} style={{ minWidth: 220 }} />
            <Column field="version" header={t('columns.version')} sortable body={versionBody} />
            <Column field="category" header={t('columns.category')} sortable body={categoryBody} />
            <Column field="lifecycleStatus" header={t('columns.status')} sortable body={statusBody} />
            <Column field="createdAt" header={t('columns.updated')} sortable body={updatedBody} />
            <Column header={t('columns.actions')} body={actionsBody} />
          </DataTable>
        </ReportsTableShell>
      )}
    </>
  );
}
