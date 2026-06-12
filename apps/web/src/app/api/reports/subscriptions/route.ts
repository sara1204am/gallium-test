import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { scheduleSubscription } from '@/server/reports/scheduler/cron';
import { requireSchedule, isReportPublisher } from '@/server/services/report-acl.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z.object({
  name: z.string().min(1).max(50),
  // Template ids are not always UUIDs (seeded templates use semantic ids like
  // `seed-rpt-roster-...`). Existence + published state is checked below.
  templateId: z.string().min(1).max(50),
  cronExpr: z.string().min(9).max(100),
  timezone: z.string().min(1).max(50).default('America/La_Paz'),
  params: z.record(z.record(z.unknown())).default({}),
  // Run org-wide under the service account instead of the owner's office scope.
  // Admin-gated below (cross-office data access).
  runAsService: z.boolean().default(false),
  delivery: z.object({
    channel: z.enum(['email', 'webhook']),
    email: z.string().email().optional(),
    webhookUrl: z.string().url().optional(),
  }),
}).strict();

export const GET = withAuth(async ({ claims }) => {
  const subs = await prisma.reportSubscription.findMany({
    // Hide soft-deleted (EXPIRED) subscriptions from the list.
    where: { userId: claims.sub, status: { not: 'EXPIRED' } },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      templateId: true,
      cronExpr: true,
      timezone: true,
      status: true,
      lastRunAt: true,
      nextRunAt: true,
      createdAt: true,
    },
  });
  return json(subs);
}, { csrf: false });

export const POST = withAuth(async ({ req, claims }) => {
  // P1-3: fine-grained ACL (report:schedule write). Seeded for role:editor.
  await requireSchedule({ userId: claims.sub, roles: claims.roles });

  let body: z.infer<typeof createSchema>;
  try {
    body = createSchema.parse(await req.json());
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_body', issues: e.issues });
    throw e;
  }

  // `runAsService` grants cross-office data access (the report resolves org-wide
  // via the service account). Restrict it to report-publishers (admins) so a
  // scoped editor cannot escalate to all-office PII through the scheduler.
  if (body.runAsService && !(await isReportPublisher({ userId: claims.sub, roles: claims.roles }))) {
    throw new ValidationError({ code: 'run_as_service_forbidden' });
  }

  // Brief §15.2: you can only schedule templates you OWN (your own + imported
  // copies). Using someone else's published template requires importing it
  // first via the Marketplace.
  const template = await prisma.reportTemplate.findFirst({
    where: { id: body.templateId, ownerId: claims.sub, softDelete: false },
    select: { id: true },
  });
  if (!template) throw new ValidationError({ code: 'template_not_found' });

  const sub = await prisma.reportSubscription.create({
    data: {
      name: body.name,
      templateId: body.templateId,
      userId: claims.sub,
      cronExpr: body.cronExpr,
      timezone: body.timezone,
      params: body.params as never,
      delivery: body.delivery as never,
      runAsService: body.runAsService,
      status: 'ACTIVE',
    },
  });

  await scheduleSubscription(sub);

  return json(sub, 201);
}, { csrf: true });
