import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';

export const paramsSchema = z.object({
  includeInactive: z.coerce.boolean().default(false),
});

export type Params = z.infer<typeof paramsSchema>;

export async function run(prisma: PrismaClient, params: Params) {
  const rows = await prisma.office.findMany({
    where: params.includeInactive ? { softDelete: false } : { softDelete: false, status: true },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      code: true,
      status: true,
      officeDependencyId: true,
      createdAt: true,
    },
  });

  return {
    rows: rows.map((r) => ({
      id: r.id,
      name: r.name ?? '—',
      code: r.code ?? '—',
      active: r.status ? 'Yes' : 'No',
      parentId: r.officeDependencyId ?? '—',
      createdAt: (r.createdAt ?? new Date()).toLocaleDateString(),
    })),
    total: rows.length,
    generatedAt: new Date().toLocaleString(),
  };
}
