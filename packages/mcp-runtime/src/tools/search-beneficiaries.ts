import { z } from 'zod';
import type { McpToolDef } from './types.js';
import { officeWhere } from './office-scope.js';

const schema = {
  query: z.string().min(2).max(200).describe('Free-text query against name, email, city'),
  limit: z.number().int().min(1).max(50).default(10).describe('Max rows to return'),
};

export const searchBeneficiariesTool: McpToolDef<typeof schema> = {
  name: 'search_beneficiaries',
  description:
    'Returns beneficiaries matching a free-text query across name, email, and city. Results are scoped to the caller office(s) — rows from other offices are never returned.',
  schema,
  handler: async (ctx, args) => {
    const where = officeWhere(ctx.officeIds);
    const rows = await ctx.prisma.beneficiary.findMany({
      where: {
        ...where,
        softDelete: false,
        OR: [
          { firstName: { contains: args.query, mode: 'insensitive' } },
          { lastName: { contains: args.query, mode: 'insensitive' } },
          { email: { contains: args.query, mode: 'insensitive' } },
          { cityCt: { contains: args.query, mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        cityCt: true,
        status: true,
        officeId: true,
      },
      orderBy: { createdAt: 'desc' },
      take: args.limit,
    });
    const text = rows.length === 0
      ? 'No beneficiaries match.'
      : `Found ${rows.length} beneficiary record(s):\n${rows
          .map(
            (r) =>
              `- ${[r.firstName, r.lastName].filter(Boolean).join(' ') || '(unnamed)'} <${r.email ?? ''}> · ${r.cityCt ?? '—'} · ${r.status ?? '—'} · id=${r.id}`,
          )
          .join('\n')}`;
    return { text, structured: rows };
  },
};
