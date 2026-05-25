// Form Engine — Services route (spec §8).
//
// Thin server wrapper. The section chrome (breadcrumb + H1 + sub-nav) comes from
// the parent `layout.tsx`; this page only mounts the interactive client
// `Services` (service list + form-assignment matrix) into the content area.
//
// `Services` reads `?component` via `useSearchParams`, which needs a Suspense
// boundary in the App Router — so it is wrapped here.

import { Suspense } from 'react';
import { Services } from '@/components/form-engine/services';

export default function AdminFormEngineServicesPage() {
  return (
    <Suspense fallback={null}>
      <Services />
    </Suspense>
  );
}
