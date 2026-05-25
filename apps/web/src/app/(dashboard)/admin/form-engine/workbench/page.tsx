// Form Engine — Workbench route (spec §5).
//
// Thin server wrapper. The section chrome (breadcrumb + H1 + sub-nav) comes from
// the parent `layout.tsx`; this page only mounts the interactive client
// Workbench (service filter + upload + master-detail) into the content area.
//
// `Workbench` reads `?component` / `?service` via `useSearchParams`, which needs
// a Suspense boundary in the App Router — so it is wrapped here.

import { Suspense } from 'react';
import { Workbench } from '@/components/form-engine/workbench';

export default function AdminFormEngineWorkbenchPage() {
  return (
    <Suspense fallback={null}>
      <Workbench />
    </Suspense>
  );
}
