import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { contactUpsertSchema } from '@/server/http/schemas/contact';
import { updateContactService, deleteContactService } from '@/server/services/beneficiary-contact.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withAuth<{ id: string; contactId: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = contactUpsertSchema.parse(raw);
  return json(await updateContactService(ctx, params.id, params.contactId, input));
});

export const DELETE = withAuth<{ id: string; contactId: string }>(async ({ ctx, params }) =>
  json(await deleteContactService(ctx, params.id, params.contactId)),
);
