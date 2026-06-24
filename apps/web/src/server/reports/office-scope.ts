import { ROLES } from '@ga10/shared';
import { prisma } from '@/server/prisma';

/**
 * Result of resolving a user's office scope for a report query.
 *
 * - `isAdmin: true`  → caller holds an admin/superadmin role; NO office filter
 *   should be applied (full cross-office access).
 * - `isAdmin: false` → caller is scoped; `officeIds` is the allowlist a query
 *   MUST be filtered by. An empty array fails closed (`officeId IN ()` matches
 *   nothing) rather than leaking every tenant's data — this covers synthetic
 *   `public:<ip>` users, who belong to no office.
 */
export interface ReportOfficeScope {
  isAdmin: boolean;
  officeIds: string[];
}

/**
 * Synthetic identity for `runAsService` subscriptions (finding P1-4). The worker
 * passes this id to the secret-guarded `/api/reports/internal/resolve` endpoint
 * when a subscription is flagged `runAsService`, so the scheduled report resolves
 * org-wide. It is admin-scoped here; the corresponding worker constant is
 * `SERVICE_ACCOUNT_USER_ID` in `apps/worker/src/jobs/report-subscription.job.ts`
 * (keep the two literals in sync). Setting `runAsService` is gated to
 * report-publishers at the subscriptions API, so this cannot be reached by a
 * non-admin owner.
 */
export const REPORTS_SERVICE_ACCOUNT_USER_ID = 'service:reports';

async function getUserOfficeIds(userId: string): Promise<string[]> {
  const rows = await prisma.user_office.findMany({
    where: { userId, softDelete: false },
    select: { officeId: true },
  });
  return rows.map((r) => r.officeId).filter(Boolean) as string[];
}

async function isAdminUser(userId: string): Promise<boolean> {
  const mapping = await prisma.role_mapping.findFirst({
    where: {
      userId,
      softDelete: false,
      // Canonical role.name literals — the superadmin role is `super_admin`
      // (underscore), NOT `superadmin`. Spelling it inline as `'superadmin'`
      // silently treated every super_admin as a scoped non-admin, so report
      // queries threw `office_access_denied` for the seeded superadmin. Go
      // through the ROLES constants per packages/shared/src/roles.ts.
      role: { name: { in: [ROLES.ADMIN, ROLES.SUPER_ADMIN] }, softDelete: false },
    },
  });
  return mapping !== null;
}

/**
 * Resolve the office allowlist that scopes report reads for `userId`.
 *
 * Mirrors the admin-bypass + office-membership pattern already used by the
 * whitelisted report queries (`queries/beneficiary-list.ts`,
 * `queries/beneficiary-detail.ts`), so all report data paths enforce the same
 * row-level security.
 */
export async function resolveReportOfficeScope(userId: string): Promise<ReportOfficeScope> {
  // The service account (runAsService subscriptions) resolves org-wide. It has no
  // role_mapping row, so short-circuit before the DB lookups.
  if (userId === REPORTS_SERVICE_ACCOUNT_USER_ID) return { isAdmin: true, officeIds: [] };

  const isAdmin = await isAdminUser(userId);
  if (isAdmin) return { isAdmin: true, officeIds: [] };
  const officeIds = await getUserOfficeIds(userId);
  return { isAdmin: false, officeIds };
}
