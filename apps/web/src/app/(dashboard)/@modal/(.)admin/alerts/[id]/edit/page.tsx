// Intercepting route — renders "edit alert" as a modal when soft-navigating to
// /admin/alerts/[id]/edit. Hard nav / refresh falls through to
// /admin/alerts/[id]/edit/page.tsx. Edit is only reachable for unsent alerts.
'use client';

import { use, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { RouteModal } from '@/components/modal/RouteModal';
import { AlertForm } from '@/components/alerts/AlertForm';
import { toFormInitialData } from '@/components/alerts/to-form-initial-data';
import { getAlert } from '@/lib/api/alert';

export default function EditAlertModal({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [isDirty, setIsDirty] = useState(false);
  const { data: alert, isLoading } = useQuery({ queryKey: ['alert', id], queryFn: () => getAlert(id) });

  function onDone() {
    router.back();
    router.refresh();
  }

  return (
    <RouteModal titleKey="adminPages.alerts.editTitle" size="lg" isDirty={isDirty}>
      {isLoading || !alert ? (
        <div className="g-skel" style={{ width: '100%', height: 200, borderRadius: 12 }} />
      ) : (
        <AlertForm
          mode="edit"
          alertId={id}
          initialData={toFormInitialData(alert)}
          onDone={onDone}
          onDirtyChange={setIsDirty}
        />
      )}
    </RouteModal>
  );
}
