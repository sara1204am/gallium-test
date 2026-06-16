import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SUPPORTED_MODELS = [
  'comms_log',
  'audit_access_log',
  'entity_audit_log',
  'ai_prompt_log',
  'dms_log',
  'retention_audit_log',
  // MIN-3: user_login_log was unbounded. Default retention = 90 days
  // (seeded in the migration `20260615_user_login_log_retention`).
  'user_login_log',
] as const;

const createSchema = z.object({
  model: z.enum(SUPPORTED_MODELS),
  label: z.string().min(1).max(200),
  days: z.number().int().positive(),
  action: z.enum(['delete']).default('delete'),
  enabled: z.boolean().default(true),
});

export const GET = withAuth(async ({ claims }) => {
  if (!claims.roles.includes('super_admin') && !claims.roles.includes('admin')) {
    throw new ForbiddenError();
  }

  const policies = await prisma.retention_policy.findMany({
    orderBy: { createdAt: 'desc' },
  });

  const withLastRun = await Promise.all(
    policies.map(async (p) => {
      const last = await prisma.retention_audit_log.findFirst({
        where: { policyId: p.id },
        orderBy: { ranAt: 'desc' },
      });
      return { ...p, lastRun: last ?? null };
    }),
  );

  return json({ policies: withLastRun, supportedModels: SUPPORTED_MODELS });
});

export const POST = withAuth(async ({ req, claims }) => {
  if (!claims.roles.includes('super_admin')) throw new ForbiddenError();

  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = createSchema.parse(raw);

  const policy = await prisma.retention_policy.create({
    data: { ...input, createdBy: claims.sub, updatedAt: Date.now() },
  });

  return json(policy, 201);
});
