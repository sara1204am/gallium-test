// Intercepting modal route — renders the "Add catalog" form as a modal over
// /catalogs on soft navigation. A hard refresh / deep link falls through to the
// full-page fallback at catalogs/new/page.tsx.
//
// Catalog editing lives on the tabbed catalog detail page (catalogs/[id]), not
// a modal. Only "new" is intercepted.
//
'use client';

import { ModalFormShell } from '@/components/modal/ModalFormShell';
import { CatalogForm } from '@/components/catalogs/CatalogForm';

export default function NewCatalogModal() {
  return (
    <ModalFormShell titleKey="catalogs.modal.createTitle" size="md">
      {({ onDone, onDirtyChange }) => (
        <CatalogForm mode="create" onDone={onDone} onDirtyChange={onDirtyChange} />
      )}
    </ModalFormShell>
  );
}
