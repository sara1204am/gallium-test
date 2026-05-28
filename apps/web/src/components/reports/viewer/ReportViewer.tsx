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
  mode?: 'modal' | 'panel';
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

  useEffect(() => {
    if (visible && status === 'idle') {
      void generate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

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
