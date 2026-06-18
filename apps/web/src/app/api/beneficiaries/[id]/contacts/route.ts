import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { contactUpsertSchema } from '@/server/http/schemas/contact';
import { listContactsService, createContactService } from '@/server/services/beneficiary-contact.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) =>
  json({ rows: await listContactsService(ctx, params.id) }),
);

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = contactUpsertSchema.parse(raw);
  return json(await createContactService(ctx, params.id, input), 201);
});
