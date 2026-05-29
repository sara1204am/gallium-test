'use client';

// Form Engine — ExportButton.
//
// Renders the "Export" trigger button. Disabled when the browser is offline.
// Click opens ExportDialog.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Tooltip } from 'primereact/tooltip';
import { useOnlineStatus } from '@/components/DataBrowser/hooks/useOnlineStatus';
import { ExportDialog } from './ExportDialog';

export interface ExportButtonProps {
  formId: string;
}

export function ExportButton({ formId }: ExportButtonProps) {
  const t = useTranslations('formEngine.export');
  const isOnline = useOnlineStatus();
  const [dialogVisible, setDialogVisible] = useState(false);

  return (
    <>
      {/* Tooltip is attached via CSS class when offline */}
      {!isOnline && (
        <Tooltip target=".fe-export-btn-offline" content={t('offline')} />
      )}
      <Button
        icon="pi pi-download"
        label={t('button')}
        className={`fe-export-btn${!isOnline ? ' fe-export-btn-offline' : ''}`}
        aria-label={t('button')}
        disabled={!isOnline}
        onClick={() => setDialogVisible(true)}
        severity="secondary"
        outlined
      />
      {/* Always mounted so the Toast inside stays alive after dialog closes */}
      <ExportDialog
        visible={dialogVisible}
        onHide={() => setDialogVisible(false)}
        formId={formId}
      />
    </>
  );
}
