import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError, NotFoundError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const patchSchema = z.object({
  label: z.string().min(1).max(200).optional(),
  days: z.number().int().positive().optional(),
  enabled: z.boolean().optional(),
});

export const PATCH = withAuth<{ id: string }>(async ({ req, claims, params }) => {
  const { id } = params;
  if (!claims.roles.includes('super_admin')) throw new ForbiddenError();

  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = patchSchema.parse(raw);

  const existing = await prisma.retention_policy.findUnique({ where: { id } });
  if (!existing) throw new NotFoundError();

  const updated = await prisma.retention_policy.update({
    where: { id },
    data: { ...input, updatedAt: Date.now() },
  });

  return json(updated);
});

export const DELETE = withAuth<{ id: string }>(async ({ claims, params }) => {
  const { id } = params;
  if (!claims.roles.includes('super_admin')) throw new ForbiddenError();

  const existing = await prisma.retention_policy.findUnique({ where: { id } });
  if (!existing) throw new NotFoundError();

  await prisma.retention_policy.delete({ where: { id } });
  return json({ deleted: true });
});
