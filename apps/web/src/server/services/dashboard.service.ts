// Dashboard Builder business logic. Mirrors the alert/notification service
// style: function-module exports that take the per-request `RequestContext`
// plus the owning `userId`, delegate persistence to dashboard.repository, and
// own DTO/business rules (auto-provision the default, reject deleting the
// default, ownership-checked autosave).
//
// User-owned, not office-scoped: every method threads `userId` (taken from
// `claims.sub` at the route) into the repository so the IDOR guard
// (`findOwned` / ownership-scoped writes) applies on every path.
import { randomUUID } from 'node:crypto';
import {
  DEFAULT_DASHBOARD_ICON,
  DEFAULT_DASHBOARD_LAYOUT,
  DEFAULT_DASHBOARD_NAME,
  STARTER_TEMPLATES,
  type DashboardConfig,
  type DashboardCreateSchemaType,
  type DashboardLayout,
  type DashboardPatchSchemaType,
  type DashboardWidgetSeed,
} from '@ga10/shared';
import type { RequestContext } from '../http/context';
import { BadRequestError, NotFoundError } from '../http/errors';
import * as repo from '../repositories/dashboard.repository';

// The auto-provisioned default dashboard's config (Appendix: 3 columns,
// comfortable density).
const DEFAULT_CONFIG: DashboardConfig = { columns: 3, density: 'comfortable' };

// Materialize template/default widget seeds (`{ type, size }`, no ids) into
// real WidgetInstances by minting a uuid `id`, an empty `title`, and an empty
// `config` per widget. Array order is preserved (it is the visual order).
function materialize(seeds: readonly DashboardWidgetSeed[]): DashboardLayout {
  return seeds.map((seed) => ({
    id: randomUUID(),
    type: seed.type,
    title: '',
    size: seed.size,
    config: {},
  }));
}

// ─── Reads ───────────────────────────────────────────────────────────────────

// On a user's first visit they own zero dashboards — auto-provision the default
// "Overview" dashboard (isDefault=true, sortOrder=0) before returning, so the
// list is never empty.
export async function listDashboards(ctx: RequestContext, userId: string) {
  const count = await repo.countByUser(ctx.prisma, userId);
  if (count === 0) {
    await repo.create(ctx.prisma, userId, {
      name: DEFAULT_DASHBOARD_NAME,
      icon: DEFAULT_DASHBOARD_ICON,
      isDefault: true,
      sortOrder: 0,
      config: DEFAULT_CONFIG,
      layout: materialize(DEFAULT_DASHBOARD_LAYOUT),
    });
  }
  return repo.listByUser(ctx.prisma, userId);
}

export async function getDashboard(ctx: RequestContext, userId: string, id: string) {
  const row = await repo.findOwned(ctx.prisma, userId, id);
  if (!row) throw new NotFoundError('dashboard_not_found');
  return row;
}

// ─── Writes ──────────────────────────────────────────────────────────────────

// Create a non-default dashboard from a starter template (blank → empty
// layout). sortOrder is appended after the user's current dashboards.
export async function createDashboard(
  ctx: RequestContext,
  userId: string,
  input: DashboardCreateSchemaType,
) {
  const template = STARTER_TEMPLATES[input.template ?? 'blank'];
  const layout = materialize(template.widgets);
  const sortOrder = await repo.countByUser(ctx.prisma, userId);
  return repo.create(ctx.prisma, userId, {
    name: input.name,
    icon: input.icon,
    isDefault: false,
    sortOrder,
    config: DEFAULT_CONFIG,
    layout,
  });
}

// Ownership-checked autosave PATCH. The route validates the body against
// dashboardPatchSchema; the service trusts the validated shape but re-checks
// ownership via the repository's ownership-scoped update (null → not owned).
export async function updateDashboard(
  ctx: RequestContext,
  userId: string,
  id: string,
  input: DashboardPatchSchemaType,
) {
  const row = await repo.patch(ctx.prisma, userId, id, input);
  if (!row) throw new NotFoundError('dashboard_not_found');
  return row;
}

// Load the owned row first so we can enforce the business rule before deleting:
// the default dashboard cannot be deleted (a user must always have a home).
export async function deleteDashboard(
  ctx: RequestContext,
  userId: string,
  id: string,
): Promise<{ ok: true }> {
  const row = await repo.findOwned(ctx.prisma, userId, id);
  if (!row) throw new NotFoundError('dashboard_not_found');
  if (row.isDefault) throw new BadRequestError('cannot_delete_default_dashboard');
  await repo.softDeleteById(ctx.prisma, userId, id);
  return { ok: true };
}

export async function reorderDashboards(
  ctx: RequestContext,
  userId: string,
  orderedIds: string[],
): Promise<{ ok: true }> {
  await repo.reorder(ctx.prisma, userId, orderedIds);
  return { ok: true };
}

export async function duplicateDashboard(
  ctx: RequestContext,
  userId: string,
  id: string,
) {
  const row = await repo.duplicate(ctx.prisma, userId, id);
  if (!row) throw new NotFoundError('dashboard_not_found');
  return row;
}
