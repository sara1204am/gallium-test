import type { NextRequest } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { catalogReorderSchema } from '@/server/http/schemas/catalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withAuth(async ({ req, ctx }) => {
  const body = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = catalogReorderSchema.parse(body);

  const operations = input.items.map((item) =>
    ctx.prisma.catalog_item.update({
      where: { id: item.id },
      data: { sortOrder: item.sortOrder, updatedAt: Date.now() },
      select: { id: true, sortOrder: true },
    }),
  );

  const results = await ctx.prisma.$transaction(operations);
  ctx.qc.invalidate('catalog').catch((err: unknown) => ctx.logger.warn({ err }, 'qc.invalidate failed'));

  return json({ updated: results.length, items: results });
});
