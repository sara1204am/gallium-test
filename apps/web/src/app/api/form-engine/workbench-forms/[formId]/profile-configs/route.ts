/**
 * GET  /api/form-engine/workbench-forms/[id]/profile-configs  — list configs
 * POST /api/form-engine/workbench-forms/[id]/profile-configs  — upsert config
 *
 * Profile configs control per-user/role/office field and section visibility
 * overrides for a given form definition.
 *
 * Casbin: form-engine:profile-config / admin (checked inside upsertProfileConfig).
 */

import { z } from 'zod';
import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { upsertProfileConfig } from '@/server/services/form-engine/profile-config.service';
import { enforceFe } from '../../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z.object({
  scopeType: z.enum(['user', 'role', 'office']),
  scopeId: z.string().min(1),
  priority: z.number().optional(),
  // AI: any allowed because JSON overrides have arbitrary field keys
  fieldOverrides: z.record(z.any()).optional(),
  sectionOverrides: z.record(z.any()).optional(),
});

type Params = { formId: string };

export const GET = withAuth<Params>(async ({ ctx, claims, params }) => {
  await enforceFe(claims.roles, 'read');

  const { formId: id } = params;

  const configs = await ctx.prisma.form_profile_config.findMany({
    where: { formDefinitionId: id },
    orderBy: { priority: 'desc' },
  });

  return json({ configs });
}, { csrf: false });

export const POST = withAuth<Params>(async ({ req, ctx, claims, params }) => {
  await enforceFe(claims.roles, 'author');

  const body = await req.json() as unknown;
  const parsed = createSchema.parse(body);
  const { formId: id } = params;

  const result = await upsertProfileConfig(ctx, id, parsed);

  return json(result, 201);
});
