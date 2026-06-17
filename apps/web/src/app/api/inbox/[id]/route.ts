import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { deleteMessageService, updateMessageService } from '@/server/services/inbox.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const patchSchema = z.object({ read: z.boolean().optional(), favorite: z.boolean().optional(), archived: z.boolean().optional() }).strict();

export const PATCH = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const patch = patchSchema.parse(raw);
  return json(await updateMessageService(ctx, params.id, patch));
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, params }) => {
  await deleteMessageService(ctx, params.id);
  return json({ ok: true });
});
