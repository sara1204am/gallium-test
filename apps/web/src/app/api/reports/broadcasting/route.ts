import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { redis } from '@/server/redis';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { listBroadcasts, createBroadcast } from '@/server/services/report-broadcasting.service';
import { requireBroadcast } from '@/server/services/report-acl.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const recipientSchema = z.object({
  externalId: z.string().min(1).max(50),
  name: z.string().min(1).max(200),
  email: z.string().email().optional(),
  extraParams: z.record(z.unknown()).optional(),
});

// Recipients can be provided explicitly OR resolved server-side from an entity
// filter spec (mass selection). Exactly one of the two must be present.
const recipientSourceSchema = z.object({
  source: z.string().min(1).max(50),
  filters: z.record(z.unknown()).default({}),
  bindingParam: z.string().min(1).max(100),
});

const createSchema = z.object({
  name: z.string().min(1).max(200),
  // Template ids may be semantic (seeded), not UUIDs — existence is validated in
  // the service, not the shape here (else seeded templates 400 on broadcast create).
  templateId: z.string().min(1).max(50),
  params: z.record(z.record(z.unknown())).default({}),
  delivery: z.object({
    channel: z.enum(['email', 'webhook', 'both']),
    webhookUrl: z.string().url().optional(),
    subject: z.string().optional(),
  }),
  recipients: z.array(recipientSchema).max(10000).optional(),
  recipientSource: recipientSourceSchema.optional(),
}).strict().refine(
  (b) => (b.recipients?.length ? 1 : 0) + (b.recipientSource ? 1 : 0) === 1,
  { message: 'Provide either recipients or recipientSource (exactly one)' },
);

export const GET = withAuth(async ({ claims }) => {
  const broadcasts = await listBroadcasts(claims.sub);
  return json(broadcasts);
}, { csrf: false, roles: ['admin', 'superadmin'] });

export const POST = withAuth(async ({ req, ctx, claims }) => {
  // P1-3: fine-grained ACL (report:broadcast write). Replaces the coarse
  // `roles: ['admin','superadmin']` gate with service-layer enforcement of the
  // seeded tuple (role:admin). enforceForUser also honors user-level grants.
  await requireBroadcast({ userId: claims.sub, roles: claims.roles });

  await consumeRateLimit(redis, { name: 'report-broadcasting-start', points: 5, duration: 3600 }, claims.sub);

  let body: z.infer<typeof createSchema>;
  try {
    body = createSchema.parse(await req.json());
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_body', issues: e.issues });
    throw e;
  }

  const broadcasting = await createBroadcast(ctx, claims.sub, body);

  return json(broadcasting, 201);
}, { csrf: true });
