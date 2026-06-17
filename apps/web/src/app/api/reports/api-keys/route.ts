import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { createApiKey, listApiKeys } from '@/server/services/report-api-key.service';
import { requireApiKeyAdmin } from '@/server/services/report-acl.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z.object({
  name: z.string().min(1).max(100),
  allowedSlugs: z.array(z.string().min(1).max(100)).min(1),
  rateLimit: z.number().int().min(1).max(10000).optional(),
  expiresAt: z.coerce.date().optional(),
}).strict();

export const GET = withAuth(async ({ claims }) => {
  // P1-3: fine-grained ACL (report:apikey admin). Replaces the broken coarse
  // `roles: ['role:admin']` gate — claims.roles are UNPREFIXED (`admin`), so
  // `['role:admin']` never matched and blocked everyone. enforceForUser uses
  // the seeded tuple (role:admin) and honors user-level grants.
  await requireApiKeyAdmin({ userId: claims.sub, roles: claims.roles });

  const keys = await listApiKeys(claims.sub);
  return json(keys);
}, { csrf: false });

export const POST = withAuth(async ({ req, claims }) => {
  // P1-3: fine-grained ACL (report:apikey admin). See GET above.
  await requireApiKeyAdmin({ userId: claims.sub, roles: claims.roles });

  let body: z.infer<typeof createSchema>;
  try {
    body = createSchema.parse(await req.json());
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_body', issues: e.issues });
    throw e;
  }

  const result = await createApiKey({
    name: body.name,
    allowedSlugs: body.allowedSlugs,
    rateLimit: body.rateLimit,
    expiresAt: body.expiresAt,
    ownerId: claims.sub,
  });

  // fullKey shown here ONCE — never stored in plaintext
  return json(result, 201);
}, { csrf: true });
