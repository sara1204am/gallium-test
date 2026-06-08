'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { useConfirmDelete } from '@/hooks/useConfirmDelete';
import { DeleteConfirmDialog } from '@/components/DeleteConfirmDialog';
import BroadcastProgress from '@/components/reports/broadcasting/BroadcastProgress';

interface RecipientStatus {
  id: string;
  externalId: string;
  name: string;
  email?: string | null;
  status: string;
  processedAt?: string | null;
}

interface Props {
  broadcastId: string;
  totalCount: number;
  initialStatus: string;
  recipients: RecipientStatus[];
}

export default function BroadcastDetailClient({ broadcastId, totalCount, initialStatus, recipients }: Props) {
  const t = useTranslations('reports.broadcasting');
  const router = useRouter();
  const toast = useToast();
  const { confirmation, showConfirm, handleConfirm, handleCancel: closeConfirm } = useConfirmDelete();
  const [starting, setStarting] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const failedCount = recipients.filter((r) => r.status === 'failed').length;
  const isTerminal = initialStatus === 'done' || initialStatus === 'failed' || initialStatus === 'cancelled';

  function getCsrf() {
    return document.cookie
      .split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith('zn45_csrf='))
      ?.split('=')[1];
  }

  async function handleStart() {
    setStarting(true);
    const csrf = getCsrf();
    try {
      const res = await fetch(`/api/reports/broadcasting/${broadcastId}/start`, {
        method: 'POST',
        headers: csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {},
      });
      if (!res.ok) throw new Error('start_failed');
      toast.success(t('toastStarted'));
      router.refresh();
    } catch {
      toast.error(t('toastError'));
    } finally {
      setStarting(false);
    }
  }

  async function handleRetry() {
    setRetrying(true);
    const csrf = getCsrf();
    try {
      const res = await fetch(`/api/reports/broadcasting/${broadcastId}/retry`, {
        method: 'POST',
        headers: csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {},
      });
      if (!res.ok) throw new Error('retry_failed');
      toast.success(t('toastRetried'));
      router.refresh();
    } catch {
      toast.error(t('toastError'));
    } finally {
      setRetrying(false);
    }
  }

  async function doCancel() {
    const csrf = getCsrf();
    try {
      const res = await fetch(`/api/reports/broadcasting/${broadcastId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
        },
        body: JSON.stringify({ status: 'cancelled' }),
      });
      if (!res.ok) throw new Error('cancel_failed');
      toast.success(t('toastCancelled'));
      router.refresh();
    } catch {
      toast.error(t('toastError'));
    }
  }

  function confirmCancel() {
    showConfirm(
      t('confirmCancelTitle'),
      t('confirmCancelMessage'),
      () => doCancel(),
      t('confirmCancelAction'),
      'danger',
    );
  }

  return (
    <div className="space-y-4">
      {initialStatus === 'pending' && (
        <Button
          label={starting ? t('actions.starting') : t('actions.start')}
          icon="pi pi-play"
          loading={starting}
          onClick={() => void handleStart()}
        />
      )}

      {isTerminal && failedCount > 0 && (
        <Button
          label={retrying ? t('actions.retrying') : t('actions.retry', { count: failedCount })}
          icon="pi pi-replay"
          severity="warning"
          loading={retrying}
          onClick={() => void handleRetry()}
        />
      )}

      <BroadcastProgress
        broadcastId={broadcastId}
        totalCount={totalCount}
        initialStatus={initialStatus}
        recipients={recipients}
        onCancel={initialStatus === 'running' ? confirmCancel : undefined}
      />

      <DeleteConfirmDialog
        confirmation={confirmation}
        onConfirm={handleConfirm}
        onCancel={closeConfirm}
        loading={confirmation?.loading ?? false}
      />
    </div>
  );
}
