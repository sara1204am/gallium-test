'use client';

// Report Designer — the report gallery (replaces report-builder-list-client).
//
// RD-1. Lists `report_definition` rows split into Reports vs Templates tabs,
// PrimeReact-styled, TanStack Query backed. The "New report" action opens the
// StartReportDialog (blank / template / AI). Creating a report navigates to
// the designer.

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { TabPanel, TabView } from 'primereact/tabview';
import {
  createDefinition,
  deleteDefinition,
  listDefinitions,
  type ReportDefinition,
} from '@/lib/api/report-definition';
import {
  listDataSources,
  listReportTemplates,
} from '@/lib/api/report-designer';
import { GalleryCard } from './GalleryCard';
import {
  StartReportDialog,
  type StartReportResult,
} from './StartReportDialog';
import { useToast } from '@/context/ToastContext';
import { useConfirmDelete } from '@/hooks/useConfirmDelete';
import { DeleteConfirmDialog } from '@/components/DeleteConfirmDialog';

/** TanStack Query keys for the gallery. */
const QK = {
  reports: ['report-definitions', 'report'] as const,
  templates: ['report-definitions', 'template'] as const,
  dataSources: ['report-data-sources'] as const,
  templateDefs: ['report-templates'] as const,
};

/**
 * The report gallery client component. Hosts the Reports/Templates tabs, the
 * search filter, and the create-a-report flow.
 */
export function ReportGallery({
  featureQueryBuilder,
}: {
  featureQueryBuilder?: boolean;
} = {}) {
  const t = useTranslations('reportDesigner.gallery');
  const router = useRouter();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  const toast = useToast();
  const { confirmation, showConfirm, handleConfirm, handleCancel } = useConfirmDelete();

  const reportsQuery = useQuery({
    queryKey: QK.reports,
    queryFn: () => listDefinitions({ limit: 100, kind: 'report' }),
  });
  const templatesQuery = useQuery({
    queryKey: QK.templates,
    queryFn: () => listDefinitions({ limit: 100, kind: 'template' }),
  });
  const dataSourcesQuery = useQuery({
    queryKey: QK.dataSources,
    queryFn: listDataSources,
  });
  const templateDefsQuery = useQuery({
    queryKey: QK.templateDefs,
    queryFn: listReportTemplates,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteDefinition(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QK.reports });
      toast.success(t('deleteSuccess'));
    },
    onError: () => {
      toast.error(t('deleteError'));
    },
  });

  const createMutation = useMutation({
    mutationFn: (result: StartReportResult) =>
      createDefinition({
        name: t('newReport'),
        queryKey: result.queryKey,
        canvas: result.canvas,
        kind: 'report',
        // Persist model names as tags so GalleryCard can show the model badge
        tags: result.tags ?? [],
      }),
    onSuccess: (created: ReportDefinition) => {
      void queryClient.invalidateQueries({ queryKey: QK.reports });
      router.push(`/reports-builder/${created.id}`);
    },
  });

  function filterRows(rows: ReportDefinition[]): ReportDefinition[] {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.description ?? '').toLowerCase().includes(q) ||
        r.tags.some((tag) => tag.toLowerCase().includes(q)),
    );
  }

  const reports = filterRows(reportsQuery.data?.rows ?? []);
  const templates = filterRows(templatesQuery.data?.rows ?? []);

  function handleUseTemplate(template: ReportDefinition) {
    createMutation.mutate({ canvas: template.canvas, queryKey: template.queryKey });
  }

  const loadError = reportsQuery.isError || templatesQuery.isError;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="p-input-icon-left">
          <i className="pi pi-search" aria-hidden />
          <InputText
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('search')}
            aria-label={t('search')}
          />
        </span>
        <Button
          type="button"
          label={t('newReport')}
          icon="pi pi-plus"
          onClick={() => setDialogOpen(true)}
          disabled={deleteMutation.isPending}
        />
      </div>

      {loadError && (
        <p className="m-0 rounded-[var(--radius)] border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-[13px] text-[var(--color-danger)]">
          {t('loadError')}
        </p>
      )}

      <TabView
        activeIndex={activeTab}
        onTabChange={(e) => setActiveTab(e.index)}
      >
        <TabPanel
          header={`${t('tabReports')} (${reportsQuery.data?.total ?? 0})`}
        >
          <GalleryGrid
            loading={reportsQuery.isPending}
            rows={reports}
            emptyText={t('emptyState')}
            emptyCta={t('emptyStateCta')}
            onEmptyCta={() => setDialogOpen(true)}
            onDelete={(id) => {
              showConfirm(
                t('delete'),
                t('deleteConfirm'),
                async () => {
                  await deleteMutation.mutateAsync(id);
                }
              );
            }}
            isDeleting={deleteMutation.isPending}
            deletingId={deleteMutation.variables}
          />
        </TabPanel>
        <TabPanel
          header={`${t('tabTemplates')} (${templatesQuery.data?.total ?? 0})`}
        >
          <GalleryGrid
            loading={templatesQuery.isPending}
            rows={templates}
            emptyText={t('emptyState')}
            onUseTemplate={handleUseTemplate}
            isDeleting={deleteMutation.isPending}
          />
        </TabPanel>
      </TabView>

      <StartReportDialog
        visible={dialogOpen}
        onHide={() => setDialogOpen(false)}
        onCreate={(result) => createMutation.mutate(result)}
        dataSources={dataSourcesQuery.data ?? []}
        templates={templateDefsQuery.data ?? []}
        featureQueryBuilder={featureQueryBuilder}
      />

      <DeleteConfirmDialog
        confirmation={confirmation}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
        loading={deleteMutation.isPending}
      />
    </div>
  );
}

function GalleryGrid({
  loading,
  rows,
  emptyText,
  emptyCta,
  onEmptyCta,
  onDelete,
  onUseTemplate,
  isDeleting = false,
  deletingId,
}: {
  loading: boolean;
  rows: ReportDefinition[];
  emptyText: string;
  emptyCta?: string;
  onEmptyCta?: () => void;
  onDelete?: (id: string) => void;
  onUseTemplate?: (definition: ReportDefinition) => void;
  isDeleting?: boolean;
  deletingId?: string;
}) {
  if (loading) {
    return (
      <p className="py-8 text-center text-[14px] text-[var(--color-muted)]">
        …
      </p>
    );
  }
  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-12 text-[var(--color-muted)]">
        <p className="m-0 text-[14px]">{emptyText}</p>
        {emptyCta && onEmptyCta && (
          <Button
            type="button"
            label={emptyCta}
            icon="pi pi-plus"
            link
            onClick={onEmptyCta}
          />
        )}
      </div>
    );
  }
  return (
    <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
      {rows.map((r) => (
        <GalleryCard
          key={r.id}
          definition={r}
          onDelete={onDelete}
          onUseTemplate={onUseTemplate}
          disabled={isDeleting}
          isDeleting={isDeleting && deletingId === r.id}
        />
      ))}
    </div>
  );
}
