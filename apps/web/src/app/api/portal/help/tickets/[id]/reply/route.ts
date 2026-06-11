import { ZodError } from 'zod';
import { json, fromHttpError } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { replyTicket } from '@/server/services/portal-help.service';
import { ticketReplySchema } from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withPortalAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  try {
    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const input = ticketReplySchema.parse(raw);
    const message = await replyTicket(ctx, params.id, claims.beneficiaryId, input.body);
    return json({ message }, 201);
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    throw e;
  }
});
