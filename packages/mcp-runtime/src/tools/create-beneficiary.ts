import { z } from 'zod';
import type { McpToolDef } from './index.js';

const schema = {
  firstName: z.string().min(1).max(255),
  lastName: z.string().min(1).max(255),
  email: z.string().email().max(254).optional(),
  cityCt: z.string().max(100).optional(),
  officeId: z.string().min(1).max(50).describe('Must be one of the caller office ids'),
};

export const createBeneficiaryTool: McpToolDef<typeof schema> = {
  name: 'create_beneficiary',
  description:
    'Creates a beneficiary record in one of the caller office ids. Requires the `mcp:write` Casbin permission.',
  schema,
  acl: { resource: 'mcp', action: 'write' },
  handler: async (ctx, args) => {
    // The Casbin gate at the SSE bootstrap already returned forbidden for
    // missing mcp:write; here we additionally pin the officeId to one the
    // caller actually belongs to (admins with `*` pass).
    if (!ctx.officeIds.includes('*') && !ctx.officeIds.includes(args.officeId)) {
      return {
        text: `forbidden: office ${args.officeId} is outside your scope.`,
      };
    }
    const created = await ctx.prisma.beneficiary.create({
      data: {
        firstName: args.firstName,
        lastName: args.lastName,
        email: args.email ?? null,
        cityCt: args.cityCt ?? null,
        officeId: args.officeId,
        status: 'active',
        updatedAt: Date.now(),
      },
      select: { id: true },
    });
    return {
      text: `Created beneficiary ${args.firstName} ${args.lastName} (id=${created.id}).`,
      structured: { id: created.id },
    };
  },
};
