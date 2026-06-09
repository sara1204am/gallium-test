import { z } from 'zod';
import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { submitForm } from '@/server/services/portal-forms.service';
import { ValidationError } from '@/server/http/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  responseJson: z.record(z.unknown()),
});

export const POST = withPortalAuth<{ id: string }>(async ({ req, claims, params }) => {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new ValidationError('invalid_json');
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) throw new ValidationError(parsed.error.flatten());

  const result = await submitForm(params.id, claims.beneficiaryId, parsed.data.responseJson);
  return json(result);
}, { csrf: true });
