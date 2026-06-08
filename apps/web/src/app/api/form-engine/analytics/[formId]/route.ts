/**
 * GET /api/form-engine/analytics/[formId]
 *
 * Aggregate stats for the response browser's Analytics tab. The same shape
 * feeds the Report Designer datasource. The service throws NotFoundError when
 * the form does not exist.
 *
 * Casbin: form-engine / read (the authoring-surface analytics view).
 */

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { getFormAnalytics } from '@/server/services/form-engine/analytics.service';
import { enforceFe } from '../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { formId: string };

export const GET = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'read');
  return json(await getFormAnalytics(ctx, params.formId));
}, { csrf: false });
