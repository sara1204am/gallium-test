// Intercepting route — renders the consent agreement management view as a modal
// when soft-navigating from /admin/consent. Hard nav / refresh falls through to
// /admin/consent/[id]/page.tsx.
//
// SD-1 verdict: admin/consent/[id] is a mixed DETAIL + management page
// (translations form + acceptances table + toggle-active). We open it as a modal
// so users can manage a consent agreement without leaving the list.
'use client';

import { use } from 'react';
import { useRouter } from 'next/navigation';
import { RouteModal } from '@/components/modal/RouteModal';
import { ConsentDetailBody } from '@/components/consent/ConsentDetailBody';

export default function ConsentDetailModal({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();

  return (
    <RouteModal titleKey="admin.consent.title" size="lg">
      <ConsentDetailBody id={id} onClose={() => { router.back(); router.refresh(); }} />
    </RouteModal>
  );
}
