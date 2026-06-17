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

// SECURITY (REQUIREMENTS R12f): bounded shapes replace `z.record(z.any())`.
// Override maps are keyed by field/section name (constrained to a safe key
// charset) and their VALUES are strict objects mirroring `FieldOverride` /
// `SectionOverride` in profile-config.service.ts — no arbitrary payloads.
const overrideKey = z.string().min(1).max(64).regex(/^[A-Za-z0-9_]+$/);

const fieldOverrideSchema = z
  .object({
    visible: z.boolean().optional(),
    required: z.boolean().optional(),
    defaultValue: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(),
    labelOverride: z.record(z.string().max(64), z.string().max(500)).optional(),
  })
  .strict();

const sectionOverrideSchema = z
  .object({
    visible: z.boolean().optional(),
    collapsed: z.boolean().optional(),
  })
  .strict();

const createSchema = z.object({
  scopeType: z.enum(['user', 'role', 'office']),
  scopeId: z.string().min(1),
  priority: z.number().optional(),
  fieldOverrides: z.record(overrideKey, fieldOverrideSchema).optional(),
  sectionOverrides: z.record(overrideKey, sectionOverrideSchema).optional(),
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
