'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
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
  const [starting, setStarting] = useState(false);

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
      await fetch(`/api/reports/broadcasting/${broadcastId}/start`, {
        method: 'POST',
        headers: csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {},
      });
      router.refresh();
    } finally {
      setStarting(false);
    }
  }

  async function handleCancel() {
    const csrf = getCsrf();
    await fetch(`/api/reports/broadcasting/${broadcastId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
      },
      body: JSON.stringify({ status: 'cancelled' }),
    });
    router.refresh();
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

      <BroadcastProgress
        broadcastId={broadcastId}
        totalCount={totalCount}
        initialStatus={initialStatus}
        recipients={recipients}
        onCancel={initialStatus === 'running' ? () => void handleCancel() : undefined}
      />
    </div>
  );
}
