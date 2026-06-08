import type { PrismaClient } from '@prisma/client';

// Read-only, role-driven system views (Spec B SV1/SV3). Seed-managed; no writes
// from the app.

export type SystemBrowserViewRow = {
  id: string;
  moduleId: string;
  role: string | null;
  priority: number;
  name: string;
  filters: unknown;
  sort: unknown;
  hiddenColumns: unknown;
  isLocked: boolean;
  createdAt: Date;
};

/**
 * Resolve the single highest-priority system view for `(moduleId, role)`.
 * A row with a null `role` applies to every role. Returns null if none.
 */
export async function resolveSystemView(
  prisma: PrismaClient,
  moduleId: string,
  role: string | null,
): Promise<SystemBrowserViewRow | null> {
  const rows = await prisma.system_browser_view.findMany({
    where: { moduleId, OR: [{ role }, { role: null }] },
    orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
    take: 1,
  });
  return (rows[0] ?? null) as SystemBrowserViewRow | null;
}

/** All system views for a module (highest priority first). */
export async function listSystemViews(
  prisma: PrismaClient,
  moduleId: string,
): Promise<SystemBrowserViewRow[]> {
  return prisma.system_browser_view.findMany({
    where: { moduleId },
    orderBy: [{ priority: 'desc' }, { name: 'asc' }],
  }) as unknown as SystemBrowserViewRow[];
}
