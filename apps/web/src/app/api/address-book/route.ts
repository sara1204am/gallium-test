import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { addressBookCreateSchema, addressBookQuerySchema } from '@/server/http/schemas/address-book';
import { listContacts, createContactService } from '@/server/services/address-book.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const sp = req.nextUrl.searchParams;
  const query = addressBookQuerySchema.parse({
    cursor: sp.get('cursor') ?? undefined,
    limit: sp.get('limit') ?? undefined,
    search: sp.get('search') ?? undefined,
    officeId: sp.get('officeId') ?? undefined,
    tags: sp.get('tags') ?? undefined,
    contactTypeCt: sp.get('contactTypeCt') ?? undefined,
    status: sp.get('status') ?? undefined,
    overdue: sp.get('overdue') ?? undefined,
    consentGiven: sp.get('consentGiven') ?? undefined,
    hasEmail: sp.get('hasEmail') ?? undefined,
    hasPhone: sp.get('hasPhone') ?? undefined,
  });

  const result = await listContacts(ctx, claims.roles, query);
  return json(result);
});

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = addressBookCreateSchema.parse(raw);

  const contact = await createContactService(ctx, claims.roles, claims.sub, input);
  return json(contact, 201);
});
