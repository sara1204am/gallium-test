import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import {
  deleteTranslation,
  findTranslationById,
  getModuleMap,
  listTranslations,
  updateTranslationValue,
  upsertTranslation,
  type UpsertTranslationInput,
} from '../repositories/translation.repository';

async function requireRead(roles: string[]): Promise<void> {
  if (!(await aclEnforce(roles, 'i18n:*', 'read'))) {
    throw new ForbiddenError('i18n_read_denied');
  }
}

async function requireWrite(roles: string[]): Promise<void> {
  if (!(await aclEnforce(roles, 'i18n:*', 'write'))) {
    throw new ForbiddenError('i18n_write_denied');
  }
}

export async function listTranslationsService(
  ctx: RequestContext,
  roles: string[],
  opts: { module?: string; lang?: string; limit: number; offset: number },
) {
  await requireRead(roles);
  return listTranslations(ctx.prisma, opts);
}

export async function upsertTranslationService(
  ctx: RequestContext,
  roles: string[],
  input: UpsertTranslationInput,
) {
  await requireWrite(roles);
  return upsertTranslation(ctx.prisma, input);
}

export async function updateTranslationService(
  ctx: RequestContext,
  roles: string[],
  id: string,
  value: string,
) {
  await requireWrite(roles);
  const existing = await findTranslationById(ctx.prisma, id);
  if (!existing) throw new NotFoundError('translation_not_found');
  return updateTranslationValue(ctx.prisma, id, value);
}

export async function deleteTranslationService(
  ctx: RequestContext,
  roles: string[],
  id: string,
) {
  await requireWrite(roles);
  const existing = await findTranslationById(ctx.prisma, id);
  if (!existing) throw new NotFoundError('translation_not_found');
  await deleteTranslation(ctx.prisma, id);
  return { id };
}

export async function getModuleMapService(
  ctx: RequestContext,
  module: string,
  lang: string,
): Promise<Record<string, string>> {
  return getModuleMap(ctx.prisma, module, lang);
}
