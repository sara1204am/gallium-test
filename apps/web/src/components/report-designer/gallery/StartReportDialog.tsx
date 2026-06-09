'use client';

// Report Designer — the "create a report" dialog.
//
// Three entry points (REPORT_DESIGNER_DESIGN §1): start blank, start from a
// template, or generate with AI. Produces a `ReportCanvas` + a query key and
// hands them to the caller, which creates the `report_definition` row.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { AppDialog } from '@/components/ui/AppDialog';
import { Dropdown } from 'primereact/dropdown';
import type { ReportCanvas } from '@ga10/shared';
import { blankCanvas } from '@/lib/api/report-definition';
import {
  listDataSources,
  listReportTemplates,
  suggestLayout,
  type DataSourceMeta,
  type ReportTemplateMeta,
} from '@/lib/api/report-designer';
import { QueryBuilderDialog } from '../datasource/QueryBuilderDialog';

type Mode = 'blank' | 'template' | 'ai' | 'queryBuilder';

export interface StartReportResult {
  canvas: ReportCanvas;
  queryKey: string;
  /** Model names to store as tags (populated for custom:* queryKeys). */
  tags?: string[];
}

interface StartReportDialogProps {
  visible: boolean;
  onHide: () => void;
  onCreate: (result: StartReportResult) => void;
  dataSources: DataSourceMeta[];
  templates: ReportTemplateMeta[];
  featureQueryBuilder?: boolean;
}

/**
 * The create-a-report dialog. Pure UI over the {@link listDataSources} /
 * {@link listReportTemplates} / {@link suggestLayout} client API; data is
 * passed in by the gallery so the dialog stays render-cheap.
 */
export function StartReportDialog({
  visible,
  onHide,
  onCreate,
  dataSources,
  templates,
  featureQueryBuilder,
}: StartReportDialogProps) {
  const t = useTranslations('reportDesigner.startDialog');
  const [mode, setMode] = useState<Mode>('blank');
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [queryKey, setQueryKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [aiError, setAiError] = useState(false);
  const [qbOpen, setQbOpen] = useState(false);

  function reset() {
    setMode('blank');
    setTemplateId(null);
    setQueryKey(null);
    setBusy(false);
    setAiError(false);
    setQbOpen(false);
  }

  function close() {
    reset();
    onHide();
  }

  async function handleCreate() {
    setAiError(false);
    if (mode === 'queryBuilder') {
      setQbOpen(true);
      return;
    }
    if (mode === 'blank') {
      onCreate({ canvas: blankCanvas(), queryKey: '' });
      close();
      return;
    }
    if (mode === 'template') {
      const tpl = templates.find((x) => x.id === templateId);
      if (!tpl) return;
      onCreate({ canvas: tpl.canvas, queryKey: tpl.queryKey });
      close();
      return;
    }
    // mode === 'ai'
    if (!queryKey) return;
    setBusy(true);
    try {
      const canvas = await suggestLayout(queryKey);
      onCreate({ canvas, queryKey });
      close();
    } catch {
      setAiError(true);
      onCreate({ canvas: blankCanvas(), queryKey });
      close();
    } finally {
      setBusy(false);
    }
  }

  const canCreate =
    mode === 'blank' ||
    (mode === 'template' && !!templateId) ||
    (mode === 'ai' && !!queryKey) ||
    mode === 'queryBuilder';

  const footer = (
    <div className="flex justify-end">
      <Button
        type="button"
        label={busy ? t('generating') : mode === 'queryBuilder' ? t('create') : t('create')}
        icon={busy ? 'pi pi-spin pi-spinner' : 'pi pi-check'}
        onClick={handleCreate}
        disabled={!canCreate || busy}
        loading={busy}
      />
    </div>
  );

  return (
    <>
      <AppDialog
        header={t('title')}
        visible={visible && !qbOpen}
        onHide={close}
        footer={footer}
        modal
        style={{ width: '540px' }}
      >
        <div className="flex flex-col gap-3 pt-2">
          {featureQueryBuilder && (
            <ModeCard
              selected={mode === 'queryBuilder'}
              icon="pi-database"
              title={t('qbTitle')}
              description={t('qbDescription')}
              onSelect={() => {
                setMode('queryBuilder');
                setQbOpen(true);
              }}
            />
          )}
          <ModeCard
            selected={mode === 'blank'}
            icon="pi-file"
            title={t('blankTitle')}
            description={t('blankDescription')}
            onSelect={() => setMode('blank')}
          />
          <ModeCard
            selected={mode === 'template'}
            icon="pi-clone"
            title={t('templateTitle')}
            description={t('templateDescription')}
          onSelect={() => setMode('template')}
        >
          {mode === 'template' && (
            <Dropdown
              value={templateId}
              options={templates.map((x) => ({ label: x.name, value: x.id }))}
              onChange={(e) => setTemplateId(e.value as string)}
              placeholder={t('pickTemplate')}
              className="mt-2 w-full"
            />
          )}
        </ModeCard>
        <ModeCard
          selected={mode === 'ai'}
          icon="pi-sparkles"
          title={t('aiTitle')}
          description={t('aiDescription')}
          onSelect={() => setMode('ai')}
        >
          {mode === 'ai' && (
            <Dropdown
              value={queryKey}
              options={dataSources.map((d) => ({
                label: d.label,
                value: d.queryKey,
              }))}
              onChange={(e) => setQueryKey(e.value as string)}
              placeholder={t('pickDataSource')}
              className="mt-2 w-full"
            />
          )}
        </ModeCard>
        {aiError && (
          <p className="m-0 text-[13px] text-[var(--color-danger)]">
            {t('aiError')}
          </p>
        )}
      </div>
    </AppDialog>

    {featureQueryBuilder && (
      <QueryBuilderDialog
        visible={qbOpen}
        onHide={() => setQbOpen(false)}
        definitionId={null}
        onConfirm={(id, _name, models) => {
          const canvas = blankCanvas();
          canvas.dataSources = [{ id: 'main', queryKey: `custom:${id}` }];
          const detailBand = canvas.bands.find((b) => b.kind === 'detail');
          if (detailBand) {
            (detailBand as any).repeatsOver = 'main';
          }
          onCreate({ canvas, queryKey: `custom:${id}`, tags: models });
          close();
        }}
      />
    )}
    </>
  );
}

function ModeCard({
  selected,
  icon,
  title,
  description,
  onSelect,
  children,
}: {
  selected: boolean;
  icon: string;
  title: string;
  description: string;
  onSelect: () => void;
  children?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className="flex w-full flex-col gap-1 rounded-[var(--radius)] border p-3 text-start"
      style={{
        borderColor: selected ? 'var(--color-primary)' : 'var(--color-border)',
        background: selected ? 'var(--color-surface)' : 'var(--color-bg)',
      }}
    >
      <span className="flex items-center gap-2">
        <i className={`pi ${icon} text-[var(--color-primary)]`} aria-hidden />
        <span className="text-[14px] font-semibold">{title}</span>
      </span>
      <span className="text-[12px] text-[var(--color-muted)]">{description}</span>
      {children}
    </button>
  );
}
