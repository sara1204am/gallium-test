'use client';

// Action row for an alert detail view (Close / Edit / Mark read / Send now /
// Delete). Shared by the @modal detail interceptor and the full-page detail
// fallback. Edit + Send are hidden once the alert is sent. Wires the send /
// mark-read / delete mutations and the send/delete confirms.

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { confirmDialog, ConfirmDialog } from 'primereact/confirmdialog';
import { ApiError, deleteAlert, getAlert, markAlertRead, sendAlert } from '@/lib/api/alert';
import { useToast } from '@/context/ToastContext';

export interface AlertDetailActionsProps {
  id: string;
  /** Called after a successful delete (e.g. close the modal / go to the list). */
  onDeleted?: () => void;
  /** Called when "Close" is pressed. */
  onClose?: () => void;
  /** Whether to render the leading Close button (modal) vs. omit it (full page). */
  showClose?: boolean;
}

export function AlertDetailActions({ id, onDeleted, onClose, showClose = true }: AlertDetailActionsProps) {
  const t = useTranslations('adminPages.alerts');
  const toast = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: alert } = useQuery({ queryKey: ['alert', id], queryFn: () => getAlert(id) });

  const sendMutation = useMutation({
    mutationFn: () => sendAlert(id),
    onSuccess: () => {
      toast.success(t('toast.sent'));
      void queryClient.invalidateQueries({ queryKey: ['alert', id] });
      void queryClient.invalidateQueries({ queryKey: ['alerts'] });
    },
    onError: (e) => toast.error(t('toast.sendFailed'), e instanceof ApiError ? `${e.status} ${e.code}` : String(e)),
  });
  const markReadMutation = useMutation({
    mutationFn: () => markAlertRead(id),
    onSuccess: () => {
      toast.success(t('toast.markedRead'));
      void queryClient.invalidateQueries({ queryKey: ['alert', id] });
    },
    onError: (e) => toast.error(t('toast.markReadFailed'), e instanceof ApiError ? `${e.status} ${e.code}` : String(e)),
  });
  const deleteMutation = useMutation({
    mutationFn: () => deleteAlert(id),
    onSuccess: () => {
      toast.success(t('toast.deleted'));
      void queryClient.invalidateQueries({ queryKey: ['alerts'] });
      onDeleted?.();
    },
    onError: (e) => toast.error(t('toast.deleteFailed'), e instanceof ApiError ? `${e.status} ${e.code}` : String(e)),
  });

  function confirmSend() {
    if (!alert) return;
    const count = alert.recipients.length;
    confirmDialog({
      header: alert.scheduledAt ? t('confirm.sendNowTitle') : t('confirm.sendTitle'),
      message: t('confirm.sendMessage', { title: alert.title, count }),
      icon: 'pi pi-send',
      acceptLabel: t('actions.sendNow'),
      rejectLabel: t('form.cancel'),
      accept: () => sendMutation.mutate(),
    });
  }
  function confirmDelete() {
    if (!alert) return;
    confirmDialog({
      header: t('confirm.deleteTitle'),
      message: t('confirm.deleteMessage', { title: alert.title }),
      icon: 'pi pi-trash',
      acceptClassName: 'p-button-danger',
      acceptLabel: t('actions.delete'),
      rejectLabel: t('form.cancel'),
      accept: () => deleteMutation.mutate(),
    });
  }

  const sent = !!alert?.sent;

  return (
    <div className="g-row" style={{ width: '100%' }}>
      <ConfirmDialog />
      {showClose && (
        <button type="button" className="g-btn g-btn-secondary g-btn-sm" onClick={onClose}>
          {t('actions.close')}
        </button>
      )}
      <span className="spacer" />
      {alert && !sent && (
        <button type="button" className="g-btn g-btn-secondary g-btn-sm" onClick={() => router.push(`/admin/alerts/${id}/edit`)}>
          {t('actions.edit')}
        </button>
      )}
      <button
        type="button"
        className="g-btn g-btn-secondary g-btn-sm"
        onClick={() => markReadMutation.mutate()}
        disabled={markReadMutation.isPending}
      >
        {t('actions.markRead')}
      </button>
      {alert && !sent && (
        <button type="button" className="g-btn g-btn-primary g-btn-sm" onClick={confirmSend} disabled={sendMutation.isPending}>
          {t('actions.sendNow')}
        </button>
      )}
      <button
        type="button"
        className="g-btn g-btn-danger-soft g-btn-sm"
        onClick={confirmDelete}
        disabled={deleteMutation.isPending}
      >
        {t('actions.delete')}
      </button>
    </div>
  );
}
