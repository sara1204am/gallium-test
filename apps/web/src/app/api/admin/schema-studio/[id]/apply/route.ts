// POST /api/admin/schema-studio/[id]/apply — write migration + schema append.
// destructiveOk MUST be true if the diff contains drop ops; otherwise 403.
// dryRun returns the rendered files without touching the filesystem.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { applyDraftSchema } from '@/server/http/schemas/schema-studio';
import { applyDraft } from '@/server/services/schema-studio.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => ({}));
  const input = applyDraftSchema.parse(raw);
  return json(await applyDraft(ctx, claims.roles, params.id, input));
});
