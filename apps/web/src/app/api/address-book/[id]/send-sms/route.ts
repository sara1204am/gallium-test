import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { ValidationError } from '@/server/http/errors';
import { sendSmsSchema } from '@/server/http/schemas/address-book';
import { getContact, addCommsLog } from '@/server/services/address-book.service';
import { sendSms } from '@/server/services/sms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = sendSmsSchema.parse(raw);

  await getContact(ctx, claims.roles, id);

  const result = await sendSms({ to: input.to, body: input.body });

  await addCommsLog(ctx, claims.roles, claims.sub, id, {
    actionType: 'sms',
    direction: 'outbound',
    body: input.body,
  });

  ctx.logger.info({ contactId: id, delivered: result.delivered }, 'address_book: send_sms');
  return new NextResponse(null, { status: 204 });
});
