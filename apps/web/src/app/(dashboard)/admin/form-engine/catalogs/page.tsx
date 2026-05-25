// Form Engine — Catalogs route (spec §7).
//
// Thin server wrapper. The section chrome (breadcrumb + H1 + sub-nav) comes from
// the parent `layout.tsx`; this page only mounts the interactive client
// Catalogs (filters + master-detail option editor) into the content area.
//
// `Catalogs` reads `?component` via `useSearchParams`, which needs a Suspense
// boundary in the App Router — so it is wrapped here.

import { Suspense } from 'react';
import { Catalogs } from '@/components/form-engine/catalogs';

export default function AdminFormEngineCatalogsPage() {
  return (
    <Suspense fallback={null}>
      <Catalogs />
    </Suspense>
  );
}
