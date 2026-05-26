// Form Engine — Editor route (spec §6). The flagship visual schema editor.
//
// Thin server wrapper. The section chrome (breadcrumb + H1 + sub-nav) comes from
// the parent `layout.tsx`; this page mounts the interactive client
// `FormEngineEditor` into the content area.
//
// The route param `[formUid]` is the 8-hex stable `uid` (the Workbench links to
// `editor/<uid ?? id>`). There is NO by-uid endpoint, so the client resolves it
// to a workbench form id by scanning `useWorkbenchForms()` — see
// `FormEngineEditor.tsx` / `editor-data.ts`.

import { Suspense } from 'react';
import { FormEngineEditor } from '@/components/form-engine/editor';

export default async function AdminFormEngineEditorPage({
  params,
}: {
  params: Promise<{ formUid: string }>;
}) {
  const { formUid } = await params;
  return (
    <Suspense fallback={null}>
      <FormEngineEditor formUid={formUid} />
    </Suspense>
  );
}
