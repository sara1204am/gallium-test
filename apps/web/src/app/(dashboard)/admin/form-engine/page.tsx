// Form Engine — project dashboard route.
//
// The Form Engine landing screen: the singleton project + its component grid.
// The data-fetching dashboard is a client component (TanStack Query against
// `/api/form-engine/*`); this route file is a thin server wrapper.

import { ProjectDashboard } from '@/components/form-engine/workbench/ProjectDashboard';

export const metadata = { title: 'Form Engine — Gallium Admin' };

export default function FormEngineDashboardPage() {
  return <ProjectDashboard />;
}
