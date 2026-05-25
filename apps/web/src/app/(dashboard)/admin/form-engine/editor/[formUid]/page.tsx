// Form Engine — visual form editor route.
//
// FE-5. The editor screen, mounted under FE-4's `admin/form-engine/`
// layout. Resolves `formUid` from the route, then hands off to the client
// editor which loads the workbench form via TanStack Query.

import { notFound } from 'next/navigation';
import { FormEngineEditorClient } from './editor-client';
import { fullWidthPage } from '@/components/full-width-page';

export const metadata = { title: 'Form Editor — Form Engine' };

interface Props {
  params: Promise<{ formUid: string }>;
}

/** The `/admin/form-engine/editor/[formUid]` page. */
export default async function FormEngineEditorPage({ params }: Props) {
  const { formUid } = await params;
  if (!formUid) notFound();
  return (
    <main style={styles.page}>
      <FormEngineEditorClient formUid={formUid} />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: fullWidthPage,
};
