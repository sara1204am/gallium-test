// Form Engine — Reviewer mode route (spec §9).
//
// Thin server wrapper. The section chrome (breadcrumb + H1 + sub-nav) comes from
// the parent `layout.tsx`; this page only mounts the interactive client
// `Reviewer` (guided field-by-field review) into the content area.
//
// The route param `[formUid]` is the 8-hex stable `uid` (the Workbench links to
// `reviewer/<uid>`). There is NO by-uid endpoint, so the client resolves it to a
// workbench form id by scanning `useWorkbenchForms()` — see `Reviewer.tsx`. The
// param is read from the server params here and handed to the client component.

import { Suspense } from 'react';
import { Reviewer } from '@/components/form-engine/reviewer';

export default async function AdminFormEngineReviewerPage({
  params,
}: {
  params: Promise<{ formUid: string }>;
}) {
  const { formUid } = await params;
  return (
    <Suspense fallback={null}>
      <Reviewer formUid={formUid} />
    </Suspense>
  );
}
