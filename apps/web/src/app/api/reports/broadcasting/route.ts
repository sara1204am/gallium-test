import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { resolveRecipients, MAX_BROADCAST_RECIPIENTS } from '@/server/reports/broadcasting/resolve-recipients';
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
  // Template ids may be semantic (seeded), not UUIDs — validate existence in the
  // service, not the shape here (else seeded templates 400 on broadcast create).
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
  const broadcasts = await prisma.broadcasting.findMany({
    where: { requestedBy: claims.sub },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      templateId: true,
      status: true,
      totalCount: true,
      sentCount: true,
      failedCount: true,
      startedAt: true,
      completedAt: true,
      createdAt: true,
    },
  });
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

  // Brief §15.2: you can only broadcast templates you OWN (your own + imported
  // copies). Using someone else's published template requires importing it
  // first via the Marketplace.
  const template = await prisma.reportTemplate.findFirst({
    where: { id: body.templateId, ownerId: claims.sub, softDelete: false },
    select: { id: true },
  });
  if (!template) throw new ValidationError({ code: 'template_not_found' });

  // Mass selection: resolve the filter spec server-side through the SAME RLS-scoped
  // service the manual search uses, so recipients can never exceed the caller's reach.
  const recipients = body.recipientSource
    ? await resolveRecipients(ctx, body.recipientSource.source, body.recipientSource.filters, body.recipientSource.bindingParam)
    : (body.recipients ?? []);
  if (recipients.length === 0) throw new ValidationError({ code: 'no_recipients_resolved' });
  if (recipients.length > MAX_BROADCAST_RECIPIENTS) throw new ValidationError({ code: 'too_many_recipients' });

  const broadcasting = await prisma.$transaction(async (tx) => {
    const bc = await tx.broadcasting.create({
      data: {
        name: body.name,
        templateId: body.templateId,
        requestedBy: claims.sub,
        sharedParams: body.params as never,
        delivery: body.delivery as never,
        status: 'pending',
        totalCount: recipients.length,
      },
    });

    await tx.broadcastRecipient.createMany({
      data: recipients.map((r) => ({
        broadcastingId: bc.id,
        externalId: r.externalId,
        name: r.name,
        email: r.email ?? null,
        extraParams: (r.extraParams as never) ?? null,
        status: 'pending',
      })),
    });

    return bc;
  });

  return json(broadcasting, 201);
}, { csrf: true });
