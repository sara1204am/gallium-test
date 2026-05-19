// Intercepting route — renders the alert detail view as a modal when
// soft-navigating from /admin/alerts. Hard nav / refresh falls through to
// /admin/alerts/[id]/page.tsx.
//
// SD-1 verdict: admin/alerts/[id] is a DETAIL page (view, send, mark-read,
// delete) — not an edit form. We open it in a modal for inline viewing,
// consistent with the "intercept both" rule from MODAL_FORMS_DESIGN §4.
'use client';

import { use } from 'react';
import { useRouter } from 'next/navigation';
import { RouteModal } from '@/components/modal/RouteModal';
import { AlertDetailBody } from '@/components/alerts/AlertDetailBody';

export default function AlertDetailModal({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();

  return (
    <RouteModal titleKey="admin.alerts.title" size="lg">
      <AlertDetailBody id={id} onClose={() => router.back()} />
    </RouteModal>
  );
}
