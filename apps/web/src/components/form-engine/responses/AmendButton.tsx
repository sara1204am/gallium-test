'use client';

// Form Engine — AmendButton atom.
//
// Renders a secondary "Amend" button that opens AmendDialog for admin users.
// Disabled when offline (with a tooltip) or for non-admin users (hidden).

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Tooltip } from 'primereact/tooltip';
import { useOnlineStatus } from '@/components/DataBrowser/hooks/useOnlineStatus';
import { AmendDialog } from './AmendDialog';

export interface FormFieldMeta {
  name: string;
  type: string;
  label?: string;
}

export interface AmendButtonProps {
  responseId: string;
  formFields: FormFieldMeta[];
  currentValues: Record<string, unknown>;
  isAdmin: boolean;
  onAmended?: () => void;
}

export function AmendButton({
  responseId,
  formFields,
  currentValues,
  isAdmin,
  onAmended,
}: AmendButtonProps) {
  const t = useTranslations('formEngine.amendments');
  const [dialogVisible, setDialogVisible] = useState(false);
  const isOnline = useOnlineStatus();

  if (!isAdmin) return null;

  const isDisabled = !isOnline;

  return (
    <>
      {isDisabled && (
        <Tooltip
          target=".fe-amend-btn-offline"
          content={t('offline')}
          position="top"
        />
      )}
      <Button
        icon="pi pi-pencil"
        label={t('button')}
        severity="secondary"
        className={isDisabled ? 'fe-amend-btn-offline' : undefined}
        disabled={isDisabled}
        onClick={() => setDialogVisible(true)}
        aria-label={t('button')}
      />
      <AmendDialog
        visible={dialogVisible}
        onHide={() => setDialogVisible(false)}
        responseId={responseId}
        formFields={formFields}
        currentValues={currentValues}
        onSuccess={() => {
          setDialogVisible(false);
          onAmended?.();
        }}
      />
    </>
  );
}
