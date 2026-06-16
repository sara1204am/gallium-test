import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { listSubscriptions, createSubscription } from '@/server/services/report-subscription.service';
import { requireSchedule, isReportPublisher } from '@/server/services/report-acl.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z.object({
  name: z.string().min(1).max(50),
  // Template ids are not always UUIDs (seeded templates use semantic ids like
  // `seed-rpt-roster-...`). Existence + published state is checked in the service.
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
  const subs = await listSubscriptions(claims.sub);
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

  const sub = await createSubscription(claims.sub, body);

  return json(sub, 201);
}, { csrf: true });
