'use client';

// Report Designer — the live HTML preview pane.
//
// RD-1. Renders the server-produced report HTML in a sandboxed iframe. The
// HTML comes from `renderPreview()`, which posts the in-editor canvas to
// `POST /api/reports/definitions/[id]/preview` (server `definition.renderer.ts`).

import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'primereact/button';
import type { ReportCanvas } from '@ga10/shared';
import { renderPreview } from '@/lib/api/report-designer';

interface PreviewPaneProps {
  /** The report definition id (`'new'` before the first save). */
  definitionId: string;
  /** The current canvas — re-renders when this changes. */
  canvas: ReportCanvas;
}

/**
 * The live preview pane. Fetches preview HTML via TanStack Query keyed on the
 * canvas, so editing the canvas refreshes the preview.
 */
export function PreviewPane({ definitionId, canvas }: PreviewPaneProps) {
  const t = useTranslations('reportDesigner.preview');

  const hasContent = canvas.bands.some((b) => b.elements.length > 0);

  const previewQuery = useQuery({
    queryKey: ['report-preview', definitionId, canvas],
    queryFn: () => renderPreview(definitionId, canvas),
    enabled: hasContent,
    staleTime: 0,
  });

  return (
    <div
      className="flex flex-1 flex-col overflow-hidden"
      data-testid="preview-pane"
    >
      <div className="flex items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5">
        <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--color-muted)]">
          {t('title')}
        </span>
        <Button
          type="button"
          icon="pi pi-refresh"
          label={t('refresh')}
          size="small"
          text
          onClick={() => void previewQuery.refetch()}
          loading={previewQuery.isFetching}
        />
      </div>

      <div className="flex-1 overflow-auto bg-[#eef2f6]">
        {!hasContent ? (
          <p className="px-6 py-12 text-center text-[13px] text-[var(--color-muted)]">
            {t('empty')}
          </p>
        ) : previewQuery.isPending ? (
          <p className="px-6 py-12 text-center text-[13px] text-[var(--color-muted)]">
            {t('loading')}
          </p>
        ) : previewQuery.isError ? (
          <p className="px-6 py-12 text-center text-[13px] text-[var(--color-danger)]">
            {t('error')}
          </p>
        ) : (
          // `srcDoc` is the server-rendered report HTML from `renderPreview()`.
          <iframe
            title={t('title')}
            data-testid="preview-iframe"
            sandbox=""
            srcDoc={previewQuery.data}
            className="h-full w-full border-0 bg-white"
          />
        )}
      </div>
    </div>
  );
}
