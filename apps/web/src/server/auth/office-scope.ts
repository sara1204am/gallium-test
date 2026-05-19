// Office-scope resolution for multi-tenant isolation.
//
// Multi-tenancy mandates `WHERE office_id IN (scope)` on every read of a
// scoped entity. Role checks (`enforce`) alone do NOT enforce this — a user
// with `beneficiary:read` could otherwise fetch a record from any office by id
// (IDOR). These helpers compute the office allowlist a query must be filtered
// by.
//
// Scope is the caller's direct offices PLUS all transitive descendant offices in
// the office tree (child offices point to their parent via `officeDependencyId`).
// A regional-office user therefore sees data from all offices beneath them.
import type { RequestContext } from '../http/context';
import { getOfficeIdsWithDescendants } from '../repositories/office.repository';
import { enforce } from './acl';

/**
 * Resolve the office-id allowlist that scopes a query for the current request.
 *
 * - Returns `undefined` when the caller holds the resource's `admin` action
 *   (cross-office / superadmin) — meaning NO office filter should be applied.
 * - Otherwise returns the caller's direct office ids expanded to include all
 *   transitive descendant offices via a recursive CTE query. An empty array is
 *   intentional and fails closed: `officeId IN ()` matches nothing rather than
 *   leaking every tenant's data.
 */
export async function resolveOfficeScope(
  ctx: RequestContext,
  resource: string,
): Promise<string[] | undefined> {
  const roles = ctx.user?.roles ?? [];
  const isAdmin = await enforce(roles, resource, 'admin').catch(() => false);
  if (isAdmin) return undefined;

  const directIds = ctx.user?.officeIds ?? [];
  if (directIds.length === 0) return [];

  return getOfficeIdsWithDescendants(ctx.prisma, directIds);
}

/**
 * Narrow a resolved scope to a single client-requested office.
 *
 * The client may pass an `officeId` filter, but it must never be trusted: a
 * scoped user could otherwise request any office. If the requested office is
 * within scope we narrow to it; otherwise the request is ignored and the full
 * scope applies. For an admin (`scope === undefined`) the requested office is
 * returned as-is so admins can still filter by office.
 */
export function narrowOfficeScope(
  scope: string[] | undefined,
  requested?: string | null,
): string[] | undefined {
  if (scope === undefined) return requested ? [requested] : undefined;
  if (requested && scope.includes(requested)) return [requested];
  return scope;
}
