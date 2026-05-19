import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { addressBookUpdateSchema } from '@/server/http/schemas/address-book';
import { getContact, updateContactService, deleteContactService } from '@/server/services/address-book.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;
  const contact = await getContact(ctx, claims.roles, id);
  return json(contact);
});

export const PUT = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = addressBookUpdateSchema.parse(raw);

  const contact = await updateContactService(ctx, claims.roles, id, claims.sub, input);
  return json(contact);
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;
  await deleteContactService(ctx, claims.roles, id);
  return new NextResponse(null, { status: 204 });
});
