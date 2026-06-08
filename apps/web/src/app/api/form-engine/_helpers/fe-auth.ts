/**
 * Form Engine authoring — shared Casbin enforcement helper (Phase 2c).
 *
 * Auth + CSRF are handled by the `withAuth` wrapper (the catalogs route style):
 * every form-engine route exports `withAuth(...)` handlers, so JWT verification,
 * the session-freshness gate, and the CSRF double-submit check for mutations all
 * run before the handler body. This helper layers the form-engine Casbin
 * resource check on top, mirroring the master `requireFeAuth(req, action)`
 * permission split (SD-1):
 *
 *   resource:  form-engine
 *   actions:   read   → GETs / reads
 *              author → mutations (POST/PUT/PATCH/DELETE)
 *              publish→ the consequential publish action
 *   granted to: admin (all three) + superadmin (wildcard) — see prisma/seed.ts.
 *
 * Usage (inside a `withAuth` handler):
 *   export const POST = withAuth(async ({ req, claims, ctx }) => {
 *     await enforceFe(claims.roles, 'author');
 *     ...
 *   });
 *
 * `enforceFe` throws `ForbiddenError` on denial; the `withAuth` wrapper maps it
 * to a 403 response (`form_engine_forbidden`), so handlers never build a
 * Response themselves.
 */

import { enforce } from '@/server/auth/acl';
import { ForbiddenError } from '@/server/http/errors';

export type FeAction = 'read' | 'author' | 'publish';

export const FE_RESOURCE = 'form-engine';

/**
 * Enforce the form-engine Casbin resource for the given action. Throws
 * `ForbiddenError('form_engine_forbidden')` if none of the caller's roles grant
 * `(form-engine, action)`.
 */
export async function enforceFe(roles: string[], action: FeAction): Promise<void> {
  const allowed = await enforce(roles, FE_RESOURCE, action);
  if (!allowed) throw new ForbiddenError('form_engine_forbidden');
}
