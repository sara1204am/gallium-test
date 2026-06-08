/**
 * POST /api/form-engine/ai/analyze
 *
 * P-FE-1 — (Re-)enqueue the heavy AI document→schema analyze job for a workbench
 * form. The source document must already be uploaded to MinIO (POST /files).
 * The non-AI pre-flight (`getAnalyzableForm`, via `enqueueAnalyze`) validates
 * the form has a file and is not already analyzing, then produces the BullMQ
 * job. The worker streams progress over `form-engine:analyze:*` WS events and
 * the result arrives as `form-engine:analyze:done` (or `:error`).
 *
 * Casbin: form-engine / author · Capability: ai.form-builder-nl
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { aiAnalyzeBody } from '@/server/http/schemas/form-engine-ai';
import { enqueueAnalyze } from '@/server/services/form-engine/ingest.service';
import { gateFeAi } from '../_helpers/fe-ai-gate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await gateFeAi(ctx, claims.roles);
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const body = aiAnalyzeBody.parse(raw);
  const result = await enqueueAnalyze(ctx, body.workbenchFormId);
  return json(result, 202);
});
