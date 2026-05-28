import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { consumeRateLimit } from '@/server/http/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const recipientSchema = z.object({
  externalId: z.string().min(1).max(50),
  name: z.string().min(1).max(200),
  email: z.string().email().optional(),
  extraParams: z.record(z.unknown()).optional(),
});

const createSchema = z.object({
  name: z.string().min(1).max(200),
  templateId: z.string().uuid(),
  params: z.record(z.record(z.unknown())).default({}),
  delivery: z.object({
    channel: z.enum(['email', 'webhook', 'both']),
    webhookUrl: z.string().url().optional(),
    subject: z.string().optional(),
  }),
  recipients: z.array(recipientSchema).min(1).max(10000),
}).strict();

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

export const POST = withAuth(async ({ req, claims }) => {
  await consumeRateLimit(redis, { name: 'report-broadcasting-start', points: 5, duration: 3600 }, claims.sub);

  let body: z.infer<typeof createSchema>;
  try {
    body = createSchema.parse(await req.json());
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_body', issues: e.issues });
    throw e;
  }

  const template = await prisma.reportTemplate.findFirst({
    where: { id: body.templateId, isPublished: true },
    select: { id: true },
  });
  if (!template) throw new ValidationError({ code: 'template_not_found' });

  const broadcasting = await prisma.$transaction(async (tx) => {
    const bc = await tx.broadcasting.create({
      data: {
        name: body.name,
        templateId: body.templateId,
        requestedBy: claims.sub,
        sharedParams: body.params as never,
        delivery: body.delivery as never,
        status: 'pending',
        totalCount: body.recipients.length,
      },
    });

    await tx.broadcastRecipient.createMany({
      data: body.recipients.map((r) => ({
        broadcastingId: bc.id,
        externalId: r.externalId,
        name: r.name,
        email: r.email ?? null,
        extraParams: r.extraParams as never ?? null,
        status: 'pending',
      })),
    });

    return bc;
  });

  return json(broadcasting, 201);
}, { csrf: true, roles: ['admin', 'superadmin'] });
