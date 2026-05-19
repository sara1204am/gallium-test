import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { ValidationError } from '@/server/http/errors';
import { sendEmailSchema } from '@/server/http/schemas/address-book';
import { getContact, addCommsLog } from '@/server/services/address-book.service';
import { send } from '@/server/mailer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = sendEmailSchema.parse(raw);

  // Verify contact exists and belongs to an accessible scope.
  await getContact(ctx, claims.roles, id);

  const result = await send({
    to: input.to,
    subject: input.subject,
    text: input.body,
    ...(input.replyTo ? { replyTo: input.replyTo } : {}),
  });

  // Record in comms log regardless of delivery outcome.
  await addCommsLog(ctx, claims.roles, claims.sub, id, {
    actionType: 'email',
    direction: 'outbound',
    subject: input.subject,
    body: input.body,
  });

  ctx.logger.info({ contactId: id, delivered: result.delivered }, 'address_book: send_email');
  return new NextResponse(null, { status: 204 });
});
