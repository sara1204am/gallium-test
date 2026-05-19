import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';

export const paramsSchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  officeId: z.string().max(50).optional(),
  status: z.enum(['active', 'inactive', 'all']).default('active'),
});

export type Params = z.infer<typeof paramsSchema>;

export async function run(prisma: PrismaClient, params: Params) {
  const where = {
    softDelete: false,
    ...(params.officeId ? { officeId: params.officeId } : {}),
    ...(params.status !== 'all' ? { status: params.status } : {}),
  };

  const rows = await prisma.beneficiary.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: params.limit,
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      status: true,
      officeId: true,
      createdAt: true,
    },
  });

  return {
    rows: rows.map((r) => ({
      id: r.id,
      firstName: r.firstName,
      lastName: r.lastName,
      email: r.email ?? '—',
      status: r.status,
      officeId: r.officeId ?? '—',
      createdAt: (r.createdAt ?? new Date()).toLocaleDateString(),
    })),
    total: rows.length,
    generatedAt: new Date().toLocaleString(),
  };
}
