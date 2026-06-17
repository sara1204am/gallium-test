import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json, error as httpError } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { requirePkiAdmin } from '@/server/services/report-acl.service';
import { revokeUserCertificate } from '@/server/reports/pki/revocation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  userId: z.string().min(1).max(50),
  reason: z.string().min(1).max(500).default('unspecified'),
}).strict();

// Revoke a user signing certificate by serial (C-5). report:pki admin only.
export const POST = withAuth<{ serial: string }>(async ({ req, claims, params }) => {
  await requirePkiAdmin({ userId: claims.sub, roles: claims.roles });
  const { serial } = params;

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_body', issues: e.issues });
    throw e;
  }

  try {
    await revokeUserCertificate(body.userId, serial, body.reason);
    return json({ revoked: true, serialNumber: serial });
  } catch (e) {
    return httpError(400, 'revoke_failed', e instanceof Error ? e.message : 'Revocation failed');
  }
}, { csrf: true });
