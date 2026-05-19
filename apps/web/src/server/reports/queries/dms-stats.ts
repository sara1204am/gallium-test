import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';

export const paramsSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  category: z.string().max(100).optional(),
});

export type Params = z.infer<typeof paramsSchema>;

export async function run(prisma: PrismaClient, params: Params) {
  const rows = await prisma.dms.findMany({
    where: {
      softDelete: false,
      ...(params.category ? { categoryCt: params.category } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: params.limit,
    select: {
      id: true,
      name: true,
      categoryCt: true,
      fileName: true,
      fileMime: true,
      fileSize: true,
      createdAt: true,
    },
  });

  return {
    rows: rows.map((r) => ({
      id: r.id,
      name: r.name,
      category: r.categoryCt ?? '—',
      fileName: r.fileName,
      mime: r.fileMime ?? '—',
      sizeMb: r.fileSize ? (Number(r.fileSize) / (1024 * 1024)).toFixed(2) : '—',
      createdAt: (r.createdAt ?? new Date()).toLocaleDateString(),
    })),
    total: rows.length,
    generatedAt: new Date().toLocaleString(),
  };
}
