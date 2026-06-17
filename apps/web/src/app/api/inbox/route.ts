import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { listInboxService, sendMessageService } from '@/server/services/inbox.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const boxSchema = z.enum(['inbox', 'sent', 'archived']).default('inbox');
const sendSchema = z
  .object({ toUserId: z.string().min(1).max(50), subject: z.string().min(1).max(200), body: z.string().min(1).max(20000) })
  .strict();

export const GET = withAuth(async ({ req, ctx }) => {
  const box = boxSchema.parse(req.nextUrl.searchParams.get('box') ?? 'inbox');
  return json({ rows: await listInboxService(ctx, box) });
});

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = sendSchema.parse(raw);
  return json(await sendMessageService(ctx, input), 201);
});
