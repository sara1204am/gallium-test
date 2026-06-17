import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import type { DocTypeCreateInput, DocTypeUpdateInput } from '../http/schemas/docs-hours';

const nowEpoch = () => Math.floor(Date.now() / 1000);

async function requireWrite(ctx: RequestContext) {
  if (!ctx.user || !(await enforce(ctx.user.roles, 'center:*', 'write'))) throw new ForbiddenError('doc_type_write_denied');
}
async function requireRead(ctx: RequestContext) {
  if (!ctx.user || !(await enforce(ctx.user.roles, 'center:*', 'read'))) throw new ForbiddenError('doc_type_read_denied');
}

export async function listDocTypesService(ctx: RequestContext) {
  await requireRead(ctx);
  return ctx.prisma.dms_def.findMany({ where: { softDelete: false }, orderBy: { name: 'asc' } });
}

export async function createDocTypeService(ctx: RequestContext, input: DocTypeCreateInput) {
  await requireWrite(ctx);
  return ctx.prisma.dms_def.create({
    data: { name: input.name, description: input.description ?? null, updatedAt: nowEpoch() },
  });
}

export async function updateDocTypeService(ctx: RequestContext, id: string, input: DocTypeUpdateInput) {
  await requireWrite(ctx);
  const existing = await ctx.prisma.dms_def.findFirst({ where: { id, softDelete: false }, select: { id: true } });
  if (!existing) throw new NotFoundError('doc_type_not_found');
  return ctx.prisma.dms_def.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      updatedAt: nowEpoch(),
    },
  });
}

export async function deleteDocTypeService(ctx: RequestContext, id: string) {
  await requireWrite(ctx);
  const existing = await ctx.prisma.dms_def.findFirst({ where: { id, softDelete: false }, select: { id: true } });
  if (!existing) throw new NotFoundError('doc_type_not_found');
  await ctx.prisma.dms_def.update({ where: { id }, data: { softDelete: true, updatedAt: nowEpoch() } });
}
