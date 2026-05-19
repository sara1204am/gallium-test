import { z } from 'zod';
import { McpForbiddenError } from '../types.js';
import type { McpToolDef } from './index.js';
import { officeWhere } from './office-scope.js';

const schema = {
  id: z.string().min(1).max(50).describe('Beneficiary id'),
};

export const getBeneficiaryTool: McpToolDef<typeof schema> = {
  name: 'get_beneficiary',
  description:
    'Returns the full beneficiary record plus its DMS file list. Rows outside the caller office scope return a structured error.',
  schema,
  handler: async (ctx, args) => {
    const where = officeWhere(ctx.officeIds);
    const beneficiary = await ctx.prisma.beneficiary.findFirst({
      where: { id: args.id, softDelete: false, ...where },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        cityCt: true,
        teacherCt: true,
        gradeLevel: true,
        birthDate: true,
        status: true,
        officeId: true,
        createdAt: true,
      },
    });
    if (!beneficiary) {
      // Distinguish "missing" from "outside office" — both surface as the
      // same MCP error to avoid leaking the existence of records in other
      // offices.
      throw new McpForbiddenError('beneficiary', 'read');
    }
    const dms = await ctx.prisma.dms.findMany({
      where: { model: 'beneficiary', modelId: args.id, softDelete: false, scanStatus: { not: 'PENDING' } },
      select: { id: true, name: true, fileName: true, fileMime: true, fileSize: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const text = [
      `Beneficiary ${args.id}`,
      `Name: ${[beneficiary.firstName, beneficiary.lastName].filter(Boolean).join(' ') || '—'}`,
      `Email: ${beneficiary.email ?? '—'}`,
      `City: ${beneficiary.cityCt ?? '—'}`,
      `Status: ${beneficiary.status ?? '—'}`,
      `DMS files: ${dms.length}`,
    ].join('\n');
    return { text, structured: { beneficiary, dms } };
  },
};
