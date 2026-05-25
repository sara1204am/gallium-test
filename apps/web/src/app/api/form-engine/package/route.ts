/**
 * GET /api/form-engine/package
 *
 * Build the full v0.4.x package for the singleton project's active component.
 * Calls the package-builder service and returns the JSON artifact plus any
 * advisory expression issues. Building is a read; applying it (publish) is a
 * separate POST.
 *
 * Casbin: form-engine / read.
 */

import { json } from '@/server/http/response';
import { NotFoundError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { resolveSingletonProjectId } from '@/server/services/form-engine/authoring.service';
import { buildPackage } from '@/server/services/form-engine/publish.service';
import { enforceFe } from '../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ claims, ctx }) => {
  await enforceFe(claims.roles, 'read');
  const projectId = await resolveSingletonProjectId(ctx.prisma);
  if (!projectId) throw new NotFoundError('no_form_engine_project');

  const { pkg, expressionIssues } = await buildPackage(ctx, projectId);
  return json({ package: pkg, expressionIssues });
}, { csrf: false });
