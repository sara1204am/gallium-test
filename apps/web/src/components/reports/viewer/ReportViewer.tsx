'use client';
import { useEffect, useState } from 'react';
import { Dialog } from 'primereact/dialog';
import { Sidebar } from 'primereact/sidebar';
import { Button } from 'primereact/button';
import { ProgressSpinner } from 'primereact/progressspinner';
import { useReport } from '@/hooks/use-report';
import { DocusealSignatureModal } from '@/components/reports/docuseal/DocusealSignatureModal';
import { useTranslations } from 'next-intl';
import type { ReportEngine, ReportOutput } from '@ga10/shared';

interface ReportViewerProps {
  templateId?: string;
  reportSlug?: string;
  params?: Record<string, unknown>;
  output?: ReportOutput;
  engine?: ReportEngine;
  /** `inline` renders the report directly in the page flow (no trigger/overlay)
   * and generates on mount — §9.3. `modal`/`panel` open on a trigger click. */
  mode?: 'modal' | 'panel' | 'inline';
  height?: string;
  trigger?: React.ReactNode;
}

export function ReportViewer({
  templateId,
  reportSlug,
  params,
  output = 'pdf',
  engine = 'auto',
  mode = 'modal',
  height = '80vh',
  trigger,
}: ReportViewerProps) {
  const t = useTranslations('reports.viewer');
  const [visible, setVisible] = useState(false);
  const { generate, status, progress, downloadUrl, error, generatedReportId } = useReport({
    templateId,
    reportSlug,
    params,
    output,
    engine,
  });
  const [sigModal, setSigModal] = useState<{ open: boolean; signUrl?: string }>({ open: false });

  const isInline = mode === 'inline';

  // When a finished report has a pending external signature, surface the
  // DocuSeal modal. We query the signature status once on completion; the modal
  // itself then takes over with its own WS/polling refresh loop.
  useEffect(() => {
    if (status !== 'done' || !generatedReportId) return;
    let cancelled = false;
    void (async () => {
      const res = await fetch(`/api/reports/signature/${generatedReportId}`);
      if (!res.ok || cancelled) return;
      const data = (await res.json()) as { status: string; signUrl?: string };
      if (data.status === 'pending') setSigModal({ open: true, signUrl: data.signUrl });
    })();
    return () => {
      cancelled = true;
    };
  }, [status, generatedReportId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: generate/status are intentionally excluded — this fires on open (visible) or on mount (inline), not on every status change.
  useEffect(() => {
    // Inline mode generates on mount; modal/panel generate when opened.
    if ((isInline || visible) && status === 'idle') {
      void generate();
    }
  }, [visible, isInline]);

  const content = (
    <div className="flex h-full flex-col items-center justify-center gap-4">
      {status === 'generating' && (
        <>
          <ProgressSpinner style={{ width: '48px', height: '48px' }} />
          <p className="text-sm text-gray-500">
            {t('generating')}{progress !== null ? ` ${progress}%` : ''}
          </p>
        </>
      )}
      {status === 'error' && (
        <p className="text-sm text-red-600">{error ?? t('error')}</p>
      )}
      {status === 'done' && downloadUrl && (
        <iframe
          src={downloadUrl}
          className="w-full rounded border"
          style={{ height }}
          title="Report preview"
        />
      )}
    </div>
  );

  const defaultTrigger = (
    <Button
      label={t('open')}
      icon="pi pi-file-pdf"
      onClick={() => setVisible(true)}
    />
  );

  // Signature modal — rendered in every branch so a pending external signature
  // surfaces regardless of the viewer's display mode (inline/panel/modal).
  const sigModalEl = generatedReportId ? (
    <DocusealSignatureModal
      generatedReportId={generatedReportId}
      initialSignUrl={sigModal.signUrl}
      visible={sigModal.open}
      onHide={() => setSigModal({ open: false })}
      onRetry={() => {
        setSigModal({ open: false });
        void generate();
      }}
    />
  ) : null;

  if (isInline) {
    return (
      <div className="w-full" style={{ height }}>
        {content}
        {sigModalEl}
      </div>
    );
  }

  if (mode === 'panel') {
    return (
      <>
        <span onClick={() => setVisible(true)}>{trigger ?? defaultTrigger}</span>
        <Sidebar
          visible={visible}
          onHide={() => setVisible(false)}
          position="right"
          style={{ width: '60vw' }}
          header={t('title')}
        >
          {content}
        </Sidebar>
        {sigModalEl}
      </>
    );
  }

  return (
    <>
      <span onClick={() => setVisible(true)}>{trigger ?? defaultTrigger}</span>
      <Dialog
        visible={visible}
        onHide={() => setVisible(false)}
        header={t('title')}
        style={{ width: '80vw', maxWidth: '1200px' }}
        modal
        draggable={false}
        resizable={false}
        dismissableMask
        closeOnEscape
      >
        {content}
      </Dialog>
      {sigModalEl}
    </>
  );
}
