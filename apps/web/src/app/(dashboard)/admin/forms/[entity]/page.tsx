// /admin/forms/[entity] — superseded by the Form Engine (PLAN §2.2).
//
// The Form Builder v3 editor (`FormBuilderEditor.tsx` / `BlockEditor.tsx`) was
// removed during the Form Engine integration. This route now redirects to the
// Form Engine workbench so any bookmarked v3-builder URLs land on the
// replacement authoring surface.
//
// The sibling `health/` route is kept — the field-health dashboard consumes
// `form-builder.service.ts`, which is orthogonal runtime/QA tooling.

import { redirect } from 'next/navigation';

export const metadata = { title: 'Form builder — Gallium Admin' };

interface Props {
  params: Promise<{ entity: string }>;
}

export default async function AdminFormBuilderPage(_props: Props) {
  redirect('/admin/form-engine/workbench');
}
