'use client';

import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { Btn } from '../ui';

export interface DeleteConfirmDialogProps {
  open: boolean;
  label: string;
  onConfirm: () => void;
  onClose: () => void;
}

export function DeleteConfirmDialog({ open, label, onConfirm, onClose }: DeleteConfirmDialogProps) {
  const t = useTranslations('translationManager.modals.delete');
  return (
    <AppDialog
      header={t('title')}
      visible={open}
      onHide={onClose}
      className="tm-root"
      style={{ width: 420, maxWidth: '95vw' }}
      modal
      dismissableMask
      aria-modal="true"
    >
      <p style={{ fontSize: 13, color: 'var(--tm-text-2)', lineHeight: 1.5 }}>
        {t('body', { key: label })}
      </p>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
        <Btn variant="ghost" onClick={onClose}>
          {t('cancel')}
        </Btn>
        <Btn
          variant="danger"
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {t('confirm')}
        </Btn>
      </div>
    </AppDialog>
  );
}
