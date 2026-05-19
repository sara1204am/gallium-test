// Form Engine — workbench route.
//
// The form-authoring workbench: source-document upload, form list, ingest
// pipeline, and per-form detail. Scoped to a component via the `component`
// search-param (deep-linked from the dashboard component grid).

import { WorkbenchClient } from '@/components/form-engine/workbench/WorkbenchClient';

export const metadata = { title: 'Workbench — Form Engine' };

interface WorkbenchPageProps {
  searchParams: Promise<{ component?: string }>;
}

export default async function FormEngineWorkbenchPage({
  searchParams,
}: WorkbenchPageProps) {
  const { component } = await searchParams;
  return <WorkbenchClient componentId={component ?? null} />;
}
