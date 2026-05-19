import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { libraryProgressSchema } from '@/server/http/schemas/library';
import { updateProgress, getProgressService } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const progress = await getProgressService(ctx, claims.roles, params.id, claims.sub);
  return json(progress ?? { progressPct: 0, lastPosition: null });
});

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { progressPct, lastPosition } = libraryProgressSchema.parse(raw);
  await updateProgress(ctx, claims.roles, params.id, claims.sub, progressPct, lastPosition as Record<string, unknown>);
  return json({ ok: true });
});
