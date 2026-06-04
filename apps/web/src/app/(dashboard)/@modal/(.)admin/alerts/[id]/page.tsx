// Intercepting route — renders the alert detail view as a modal when
// soft-navigating from /admin/alerts. Hard nav / refresh falls through to
// /admin/alerts/[id]/page.tsx. The detail is a read-only view; actions (edit,
// send, mark-read, delete) live in the footer row.
'use client';

import { use } from 'react';
import { useRouter } from 'next/navigation';
import { RouteModal } from '@/components/modal/RouteModal';
import { AlertDetailBody } from '@/components/alerts/AlertDetailBody';
import { AlertDetailActions } from '@/components/alerts/AlertDetailActions';

export default function AlertDetailModal({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();

  return (
    <RouteModal titleKey="adminPages.alerts.detailTitle" size="lg">
      <AlertDetailBody id={id} />
      <div style={{ marginTop: 20, borderTop: '1px solid var(--g-border)', paddingTop: 16 }}>
        <AlertDetailActions id={id} onClose={() => router.back()} onDeleted={() => router.back()} />
      </div>
    </RouteModal>
  );
}
