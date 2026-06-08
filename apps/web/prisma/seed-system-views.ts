// DataBrowser system views + feature flag seed — idempotent.
// Seeds the locked "system" browser views (system_browser_view) shown to all
// users on the beneficiaries / admin-users DataBrowser mounts, plus the
// `databrowser:visualRedesign` feature flag (system_setting).
//
// Stable, deterministic ids (`sysview-<module>-<role>-<slug>`) so re-runs upsert
// the same rows rather than creating duplicates.
import type { PrismaClient } from '@prisma/client';
import type { InputJsonValue } from '@prisma/client/runtime/library';

type SystemViewSeed = {
  id: string;
  moduleId: string;
  role: string | null;
  priority: number;
  name: string;
  filters: Record<string, unknown>;
  sort: { field: string; dir: 'asc' | 'desc' } | null;
  hiddenColumns: string[];
  isLocked: boolean;
};

const SYSTEM_VIEWS: SystemViewSeed[] = [
  {
    id: 'sysview-beneficiaries-viewer-active',
    moduleId: 'beneficiaries',
    role: 'viewer',
    priority: 10,
    name: 'Active only',
    filters: { status: 'active' },
    sort: { field: 'name', dir: 'asc' },
    hiddenColumns: [],
    isLocked: true,
  },
  {
    id: 'sysview-beneficiaries-all-pending-review',
    moduleId: 'beneficiaries',
    role: null,
    priority: 0,
    name: 'Pending review',
    filters: { status: 'pending' },
    sort: { field: 'createdAt', dir: 'desc' },
    hiddenColumns: [],
    isLocked: true,
  },
  {
    id: 'sysview-admin-users-viewer-active-staff',
    moduleId: 'admin-users',
    role: 'viewer',
    priority: 10,
    name: 'Active staff',
    filters: { status: 'active' },
    sort: { field: 'lastLogin', dir: 'desc' },
    hiddenColumns: [],
    isLocked: true,
  },
];

const VISUAL_REDESIGN_FLAG_KEY = 'databrowser:visualRedesign';

export async function seedSystemViews(prisma: PrismaClient): Promise<void> {
  for (const view of SYSTEM_VIEWS) {
    const data = {
      moduleId: view.moduleId,
      role: view.role,
      priority: view.priority,
      name: view.name,
      filters: view.filters as InputJsonValue,
      sort: (view.sort ?? undefined) as InputJsonValue | undefined,
      hiddenColumns: view.hiddenColumns as InputJsonValue,
      isLocked: view.isLocked,
    };
    await prisma.system_browser_view.upsert({
      where: { id: view.id },
      update: data,
      create: { id: view.id, ...data },
    });
  }

  // DataBrowser visual redesign feature flag — the redesign is live, default on.
  await prisma.system_setting.upsert({
    where: { key: VISUAL_REDESIGN_FLAG_KEY },
    update: { value: true, updatedBy: 'seed' },
    create: { key: VISUAL_REDESIGN_FLAG_KEY, value: true, updatedBy: 'seed' },
  });
}
