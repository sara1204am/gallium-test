/**
 * POST /api/form-engine/ai/catalog-review
 *
 * P-FE-8 (sub-surface B) — AI review of a specific project catalog. Returns an
 * editable-flag recommendation, duplicate suggestions, and missing-option
 * suggestions for the catalogs option editor.
 *
 * Casbin: form-engine / author · Capability: ai.form-builder-nl
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { aiCatalogReviewBody } from '@/server/http/schemas/form-engine-ai';
import { catalogReviewForId } from '@/server/services/form-engine/ai.service';
import { gateFeAi } from '../_helpers/fe-ai-gate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await gateFeAi(ctx, claims.roles);
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const body = aiCatalogReviewBody.parse(raw);
  const result = await catalogReviewForId(ctx, body.catalogId);
  return json(result);
});
