// Full-page fallback for /admin/alerts/[id]/edit — edit an unsent alert. Shown
// on hard refresh / deep link. Fetches the alert and feeds it to AlertForm in
// edit mode, wrapped in page chrome.
'use client';

import { use } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { FormPageShell } from '@/components/modal/FormPageShell';
import { AlertForm } from '@/components/alerts/AlertForm';
import { toFormInitialData } from '@/components/alerts/to-form-initial-data';
import { getAlert } from '@/lib/api/alert';

export default function EditAlertPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('adminPages.alerts');
  const router = useRouter();
  const { data: alert, isLoading } = useQuery({ queryKey: ['alert', id], queryFn: () => getAlert(id) });

  return (
    <FormPageShell rootLabel="Gallium" listLabel={t('breadcrumb')} listHref="/admin/alerts" title={t('editTitle')}>
      {({ onDone, onDirtyChange }) =>
        isLoading || !alert ? (
          <div className="g-skel" style={{ width: '100%', height: 200, borderRadius: 12 }} />
        ) : (
          <AlertForm
            mode="edit"
            alertId={id}
            initialData={toFormInitialData(alert)}
            onDone={() => {
              onDone();
              router.push(`/admin/alerts/${id}`);
            }}
            onDirtyChange={onDirtyChange}
          />
        )
      }
    </FormPageShell>
  );
}
