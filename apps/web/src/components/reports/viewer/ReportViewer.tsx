'use client';
import { useEffect, useState } from 'react';
import { Dialog } from 'primereact/dialog';
import { Sidebar } from 'primereact/sidebar';
import { Button } from 'primereact/button';
import { ProgressSpinner } from 'primereact/progressspinner';
import { useReport } from '@/hooks/use-report';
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
  const { generate, status, progress, downloadUrl, error } = useReport({
    templateId,
    reportSlug,
    params,
    output,
    engine,
  });

  const isInline = mode === 'inline';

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
          <p className="text-sm text-[var(--color-muted)]">
            {t('generating')}{progress !== null ? ` ${progress}%` : ''}
          </p>
        </>
      )}
      {status === 'error' && (
        <p className="text-sm text-[var(--color-danger)]">{error ?? t('error')}</p>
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

  if (isInline) {
    return (
      <div className="w-full" style={{ height }}>
        {content}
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
    </>
  );
}
