import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { enrichContactSchema } from '@/server/http/schemas/address-book';
import { getContact } from '@/server/services/address-book.service';
import { contactEnrichQueue } from '@/server/queues/contact-enrich.queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const { provider } = enrichContactSchema.parse(raw);

  // Verify the contact exists and the caller has access before enqueuing.
  const contact = await getContact(ctx, claims.roles, id);

  const job = await contactEnrichQueue.add('run', { contactId: id, provider });

  return json({ jobId: job.id, contact }, 202);
});
