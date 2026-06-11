'use client';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Tag } from 'primereact/tag';
import { Button } from 'primereact/button';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { GenerateReportDialog } from '@/components/reports/viewer/GenerateReportDialog';
import { TemplateActivityDialog } from '@/components/reports/viewer/TemplateActivityDialog';
import { EmptyState } from '@/components/portal/ui/EmptyState';
import NewTemplateButton from './NewTemplateButton';
import { LayoutThumbnail } from '@/components/reports/designer/presets/LayoutThumbnail';
import type { CanvasElement } from '@ga10/shared';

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
  // Slim page-0 elements for the list thumbnail (#4 / 1B).
  thumbnail?: CanvasElement[];
}

interface Props {
  templates: TemplateRow[];
}

// Status â†’ PrimeReact Tag severity + i18n label key.
const STATUS_META: Record<LifecycleStatus, { severity: 'warning' | 'info' | 'success' | 'danger'; key: string; icon?: string }> = {
  draft: { severity: 'warning', key: 'draft' },
  in_review: { severity: 'info', key: 'inReview', icon: 'pi pi-clock' },
  published: { severity: 'success', key: 'published', icon: 'pi pi-check-circle' },
  deprecated: { severity: 'danger', key: 'deprecated', icon: 'pi pi-ban' },
};

function readCsrf(): string | undefined {
  return document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith('ga10_csrf='))
    ?.split('=')[1];
}

export default function TemplatesTable({ templates }: Props) {
  const t = useTranslations('reports.templates');
  const router = useRouter();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [transitioningId, setTransitioningId] = useState<string | null>(null);
  // Template being generated via the on-demand param dialog.
  const [genFor, setGenFor] = useState<TemplateRow | null>(null);
  // Template whose generation/signature activity log is open.
  const [activityFor, setActivityFor] = useState<TemplateRow | null>(null);

  // True while ANY row action is in flight. We lock every button across the table
  // until it resolves, so the user can't fire a second action (e.g. approve another
  // row) before the first completes â€” the list re-fetches on success.
  const anyBusy = deletingId !== null || togglingId !== null || transitioningId !== null;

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
    // Sync is destructive to local edits â†’ confirm first (D6).
    confirmDialog({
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
          // surface error minimally â€” user can retry
          alert(t('deleteError'));
        } finally {
          setDeletingId(null);
        }
      },
    });
  }

  return (
    <>
      <ConfirmDialog />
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
            <div className="flex items-center justify-center gap-2">
              <NewTemplateButton />
              <Link href="/reports">
                <Button label={t('emptyWizard')} icon="pi pi-compass" outlined />
              </Link>
            </div>
          }
        />
      ) : (
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-gray-500">
            <th className="py-2 pr-4">{t('columns.name')}</th>
            <th className="py-2 pr-4">{t('columns.version')}</th>
            <th className="py-2 pr-4">{t('columns.category')}</th>
            <th className="py-2 pr-4">{t('columns.status')}</th>
            <th className="py-2 pr-4">{t('columns.updated')}</th>
            <th className="py-2">{t('columns.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {templates.map((tmpl) => {
            const status = (STATUS_META[tmpl.lifecycleStatus as LifecycleStatus] ?? STATUS_META.draft);
            const busy = transitioningId === tmpl.id;
            return (
              <tr key={tmpl.id} className="border-b hover:bg-gray-50">
                <td className="py-2 pr-4 font-medium">
                  <div className="flex items-center gap-2">
                    <span
                      className="shrink-0 overflow-hidden rounded border border-gray-200"
                      style={{ width: 30, lineHeight: 0 }}
                    >
                      <LayoutThumbnail elements={tmpl.thumbnail ?? []} width={30} />
                    </span>
                    <span>{tmpl.name}</span>
                  </div>
                </td>
                <td className="py-2 pr-4 text-xs text-gray-600">
                  <span className="inline-block rounded-full bg-gray-100 px-2 py-0.5 font-medium text-gray-700">
                    v{tmpl.version}
                  </span>
                </td>
                <td className="py-2 pr-4 text-xs">{tmpl.category ?? '—'}</td>
                <td className="py-2 pr-4">
                  <div className="flex items-center gap-1">
                    <Tag value={t(status.key)} severity={status.severity} rounded icon={status.icon} className="px-2" />
                    {tmpl.updateAvailable && (
                      <Tag value={t('updateAvailable')} severity="info" rounded icon="pi pi-arrow-circle-down" className="px-2" />
                    )}
                  </div>
                </td>
                <td className="py-2 pr-4 text-xs text-gray-500">
                  {new Date(tmpl.createdAt).toLocaleDateString()}
                </td>
                <td className="py-2">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/reports/designer/${tmpl.id}`}
                      aria-disabled={anyBusy}
                      tabIndex={anyBusy ? -1 : undefined}
                      style={anyBusy ? { pointerEvents: 'none' } : undefined}
                    >
                      <Button label={t('edit')} icon="pi pi-file-edit" size="small" outlined disabled={anyBusy} />
                    </Link>

                    {/* On-demand generation with a parameter prompt â€” available for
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

                    {/* draft â†’ send to review (author) or direct publish (report:publish) */}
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

                    {/* in_review â†’ approve / reject (report:publish) */}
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

                    {/* published â†’ deprecate (D3: retiro correcto; sin 'despublicar'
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

                    {/* deprecated â†’ restore (report:publish) */}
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

                    {/* BL-05: source updated â†’ sync (pull) or ignore */}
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
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      )}
    </>
  );
}
