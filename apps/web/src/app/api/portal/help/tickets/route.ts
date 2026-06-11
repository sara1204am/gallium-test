import { z } from 'zod';
import { ZodError } from 'zod';
import { json } from '@/server/http/response';
import { fromHttpError } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { getTickets, submitTicket } from '@/server/services/portal-help.service';
import { ticketCreateSchema } from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.string().max(30).optional(),
});

export const GET = withPortalAuth(async ({ req, ctx, claims }) => {
  const { searchParams } = new URL(req.url);
  const q = listQuerySchema.parse({
    page: searchParams.get('page') ?? undefined,
    limit: searchParams.get('limit') ?? undefined,
    status: searchParams.get('status') ?? undefined,
  });
  const result = await getTickets(ctx, claims.beneficiaryId, q);
  return json(result);
}, { csrf: false });

export const POST = withPortalAuth(async ({ req, ctx, claims }) => {
  try {
    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const input = ticketCreateSchema.parse(raw);
    const ticket = await submitTicket(ctx, claims.beneficiaryId, {
      subject: input.subject,
      categoryCt: input.categoryCt,
      priority: input.priority,
      body: input.body,
    });
    return json({ ticket }, 201);
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    throw e;
  }
});
