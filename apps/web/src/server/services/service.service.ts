import type { RequestContext } from '../http/context';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import type { OrgCreateInput, OrgUpdateInput } from '../http/schemas/organization';
import * as repo from '../repositories/service.repository';

export type { ServiceRow } from '../repositories/service.repository';

async function requireWrite(ctx: RequestContext): Promise<void> {
  if (!ctx.user) throw new ForbiddenError();
  if (await enforce(ctx.user.roles, 'service:*', 'write')) return;
  throw new ForbiddenError('service_write_denied');
}
async function requireRead(ctx: RequestContext): Promise<void> {
  if (!ctx.user) throw new ForbiddenError();
  if (await enforce(ctx.user.roles, 'service:*', 'read')) return;
  throw new ForbiddenError('service_read_denied');
}

export async function listServicesService(
  ctx: RequestContext,
  params: { cursor?: string; limit: number; search?: string },
) {
  await requireRead(ctx);
  return repo.list(ctx.prisma, params);
}

export async function getServiceService(ctx: RequestContext, id: string) {
  await requireRead(ctx);
  const row = await repo.findById(ctx.prisma, id);
  if (!row) throw new NotFoundError('service_not_found');
  return row;
}

export async function createServiceService(ctx: RequestContext, input: OrgCreateInput) {
  await requireWrite(ctx);
  if (await repo.checkCodeExists(ctx.prisma, input.code)) throw new ConflictError('code_taken');
  return repo.create(ctx.prisma, input as never);
}

export async function updateServiceService(ctx: RequestContext, id: string, input: OrgUpdateInput) {
  await requireWrite(ctx);
  const existing = await repo.findById(ctx.prisma, id);
  if (!existing) throw new NotFoundError('service_not_found');
  return repo.update(ctx.prisma, id, input as never);
}

export async function deleteServiceService(ctx: RequestContext, id: string) {
  await requireWrite(ctx);
  const existing = await repo.findById(ctx.prisma, id);
  if (!existing) throw new NotFoundError('service_not_found');
  await repo.softDelete(ctx.prisma, id);
}
