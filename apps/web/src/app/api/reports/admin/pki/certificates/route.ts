import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json, error as httpError } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { requirePkiAdmin } from '@/server/services/report-acl.service';
import { issueUserCertificate } from '@/server/reports/pki/certificate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  userId: z.string().min(1).max(50),
  commonName: z.string().min(1).max(200),
}).strict();

// Issue a user signing certificate (C-5). report:pki admin only.
export const POST = withAuth(async ({ req, claims }) => {
  await requirePkiAdmin({ userId: claims.sub, roles: claims.roles });

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_body', issues: e.issues });
    throw e;
  }

  try {
    const cert = await issueUserCertificate(body.userId, body.commonName);
    return json({ serialNumber: cert.serialNumber, validTo: cert.validTo }, 201);
  } catch (e) {
    return httpError(500, 'issue_failed', e instanceof Error ? e.message : 'Certificate issue failed');
  }
}, { csrf: true });
