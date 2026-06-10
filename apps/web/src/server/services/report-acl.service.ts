import { prisma } from '@/server/prisma';
import { ForbiddenError } from '@/server/http/errors';
import { enforceForUser } from '@/server/auth/acl';

/**
 * Service-layer ACL enforcement for the reports module (brief §14.1, finding
 * P1-3). The 8 `report:*` Casbin tuples are seeded in `prisma/seed.ts`, but
 * before this module only `report:marketplace` / `report:publish` were actually
 * enforced (see `report-marketplace.service.ts`). The other tuples were dead
 * policy. These `requireX` helpers mirror that exact pattern — each calls
 * `enforceForUser(prisma, userId, roles, obj, act)` and throws `ForbiddenError`
 * (→ HTTP 403) when the caller's roles (or user-level grants) don't match the
 * seeded tuple.
 *
 * Role-claim shape: `claims.roles` carries UNPREFIXED role names (`admin`,
 * `editor`, …) — they come straight from `role.name` in
 * `extractAuthClaims` (`user.repository.ts`). `enforce()` (acl.ts) prepends
 * `role:` itself, so the unprefixed `claims.roles` array is what
 * `enforceForUser` expects. Do NOT pass `role:`-prefixed strings here.
 */
export interface ReportAuth {
  userId: string;
  roles: string[];
}

async function require(auth: ReportAuth, obj: string, act: string): Promise<void> {
  const allowed = await enforceForUser(prisma, auth.userId, auth.roles, obj, act);
  if (!allowed) throw new ForbiddenError(`${obj}:${act}`);
}

/** `report:schedule` write — subscriptions create / update / pause / delete. */
export function requireSchedule(auth: ReportAuth): Promise<void> {
  return require(auth, 'report:schedule', 'write');
}

/** `report:broadcast` write — broadcasting create / start. */
export function requireBroadcast(auth: ReportAuth): Promise<void> {
  return require(auth, 'report:broadcast', 'write');
}

/** `report:apikey` admin — API key create / list / revoke. */
export function requireApiKeyAdmin(auth: ReportAuth): Promise<void> {
  return require(auth, 'report:apikey', 'admin');
}

/** `report:pki` admin — PKI init panel. */
export function requirePkiAdmin(auth: ReportAuth): Promise<void> {
  return require(auth, 'report:pki', 'admin');
}

/** `report:settings` admin — reports-module settings card (PKI identity, signing,
 * generation, retention). */
export function requireReportSettingsAdmin(auth: ReportAuth): Promise<void> {
  return require(auth, 'report:settings', 'admin');
}

/** `datasource:*` admin — datasource management. */
export function requireDatasourceAdmin(auth: ReportAuth): Promise<void> {
  return require(auth, 'datasource:*', 'admin');
}

/**
 * Non-throwing capability check: does the caller hold the report-publisher
 * capability (`report:publish` write, seeded for role:admin)? Used as the
 * "manage any template" admin-override on the template DELETE / publish routes,
 * replacing the previous hardcoded `claims.roles.some(r => r === 'admin')`
 * string comparison. Sourcing it from Casbin means user-level grants/denies are
 * honored and there is no hardcoded role literal in the route handler.
 */
export function isReportPublisher(auth: ReportAuth): Promise<boolean> {
  return enforceForUser(prisma, auth.userId, auth.roles, 'report:publish', 'write');
}
