import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { ValidationError } from '@/server/http/errors';
import { mergeContactsSchema } from '@/server/http/schemas/address-book';
import { mergeContactsService } from '@/server/services/address-book.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = mergeContactsSchema.parse(raw);

  await mergeContactsService(ctx, claims.roles, input);
  return new NextResponse(null, { status: 204 });
});
