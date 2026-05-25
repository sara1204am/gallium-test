/**
 * GET /api/form-engine/project
 *
 * Returns the singleton Form Engine project together with its components
 * (count-decorated). This is the dashboard's bootstrap endpoint and the
 * canonical source for the project language list.
 *
 * Casbin: form-engine / read.
 */

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { getProject } from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ claims, ctx }) => {
  await enforceFe(claims.roles, 'read');
  const { project, components } = await getProject(ctx);
  return json({ project, components });
}, { csrf: false });
