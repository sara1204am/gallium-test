'use client';

import { Button } from 'primereact/button';
import { ConfirmDialog } from 'primereact/confirmdialog';
import { useTranslations } from 'next-intl';
import type { DeleteConfirmation } from '@/hooks/useConfirmDelete';

interface DeleteConfirmDialogProps {
  confirmation: DeleteConfirmation | null;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
  loading: boolean;
}

export function DeleteConfirmDialog({ confirmation, onConfirm, onCancel, loading }: DeleteConfirmDialogProps) {
  const t = useTranslations('common');
  if (!confirmation) return null;

  return (
    <ConfirmDialog
      visible={confirmation.visible}
      onHide={onCancel}
      icon={confirmation.severity === 'danger' || !confirmation.severity ? "pi pi-exclamation-triangle" : "pi pi-info-circle"}
      header={confirmation.title}
      message={confirmation.message}
      pt={{ root: { className: 'g-confirm' } }}
      footer={
        <div className="flex justify-end gap-2">
          <Button label={t('cancel')} severity="secondary" onClick={onCancel} disabled={loading} />
          <Button 
            label={confirmation.actionLabel || t('delete')} 
            severity={(confirmation.severity as string | undefined) === 'primary' ? undefined : (confirmation.severity ?? 'danger')}
            loading={loading} 
            onClick={onConfirm} 
          />
        </div>
      }
    />
  );
}
