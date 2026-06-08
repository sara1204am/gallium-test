/**
 * POST /api/form-engine/workbench-forms/[formId]/versions/[version]/restore
 *
 * Restore a historical version as the new current state. History is
 * append-only: the live form's schema + choiceLists are overwritten to match
 * the restored snapshot, and a NEW version row (v = current + 1) is created
 * labeled "Restored from vN".
 *
 * Casbin: form-engine / author.
 */

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { versionParamSchema } from '@/server/http/schemas/form-engine';
import { restoreFormVersion } from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../../../../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { formId: string; version: string };

export const POST = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'author');
  const version = versionParamSchema.parse(params.version);
  const result = await restoreFormVersion(ctx, params.formId, version, claims.sub);
  return json({ ...result, formId: params.formId });
});
