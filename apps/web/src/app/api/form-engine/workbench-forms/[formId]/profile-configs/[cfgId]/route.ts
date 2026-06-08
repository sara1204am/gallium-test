/**
 * PUT    /api/form-engine/workbench-forms/[id]/profile-configs/[cfgId]  — update
 * DELETE /api/form-engine/workbench-forms/[id]/profile-configs/[cfgId]  — delete
 *
 * Mutates a specific profile-config record.
 *
 * Casbin: form-engine:profile-config / admin.
 */

import { z } from 'zod';
import { json } from '@/server/http/response';
import { ForbiddenError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const updateSchema = z.object({
  priority: z.number().optional(),
  // AI: any allowed because JSON overrides have arbitrary field keys
  fieldOverrides: z.record(z.any()).optional(),
  sectionOverrides: z.record(z.any()).optional(),
});

type Params = { formId: string; cfgId: string };

async function assertAdminAccess(roles: string[]): Promise<void> {
  const allowed = await enforce(roles, 'form-engine:profile-config', 'admin');
  if (!allowed) throw new ForbiddenError('profile_config_denied');
}

export const PUT = withAuth<Params>(async ({ req, ctx, claims, params }) => {
  await assertAdminAccess(claims.roles);

  const body = await req.json() as unknown;
  const parsed = updateSchema.parse(body);
  const { cfgId } = params;

  const config = await ctx.prisma.form_profile_config.update({
    where: { id: cfgId },
    data: {
      ...(parsed.priority !== undefined ? { priority: parsed.priority } : {}),
      // AI: any allowed because Prisma JSON type constraints for fieldOverrides/sectionOverrides
      ...(parsed.fieldOverrides !== undefined ? { fieldOverrides: parsed.fieldOverrides as any } : {}),
      ...(parsed.sectionOverrides !== undefined ? { sectionOverrides: parsed.sectionOverrides as any } : {}),
      updatedAt: Date.now(),
    },
  });

  return json({ config });
});

export const DELETE = withAuth<Params>(async ({ ctx, claims, params }) => {
  await assertAdminAccess(claims.roles);

  const { cfgId } = params;

  await ctx.prisma.form_profile_config.delete({ where: { id: cfgId } });

  return json({ success: true });
});
