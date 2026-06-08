/**
 * GET  /api/translations/glossary/ai-build/[batchId] — read staged candidates.
 * POST /api/translations/glossary/ai-build/[batchId] — apply approved subset.
 */
import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { GlossaryAiBuildService } from '@/server/services/translations/ai/glossary-ai-build.service';
import { GlossaryService } from '@/server/services/translations/glossary.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ApplyBody = z
  .object({
    approvedIds: z.array(z.string().min(1).max(100)).min(1).max(500),
  })
  .strict();

export const GET = withAuth<{ batchId: string }>(
  async ({ ctx, params }) => {
    const batch = await new GlossaryAiBuildService(ctx).getBatch(params.batchId);
    if (!batch) return error(404, 'batch_not_found');
    return json(batch);
  },
  { roles: ['admin', 'developer'], csrf: false },
);

export const POST = withAuth<{ batchId: string }>(
  async ({ req, ctx, params }) => {
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = ApplyBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const batch = await new GlossaryAiBuildService(ctx).getBatch(params.batchId);
    if (!batch) return error(404, 'batch_not_found');
    const approved = new Set(parsed.data.approvedIds);
    const service = new GlossaryService(ctx);
    let applied = 0;
    let skipped = 0;
    for (const c of batch.candidates) {
      if (!approved.has(c.id)) continue;
      try {
        await service.create({
          term: c.term,
          description: c.description || null,
          isMandatory: false,
          translations: c.translations,
        });
        applied += 1;
      } catch {
        // Likely a unique-term conflict — skip silently.
        skipped += 1;
      }
    }
    return json({ applied, skipped });
  },
  { roles: ['admin', 'developer'] },
);
