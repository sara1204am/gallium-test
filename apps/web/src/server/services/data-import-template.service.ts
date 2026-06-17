import type { Prisma, PrismaClient } from '@prisma/client';
import type { RequestContext } from '../http/context';
import { BadRequestError, ForbiddenError, NotFoundError } from '../http/errors';

export type TemplateLevel = 'SINGLE' | 'MULTI';

export interface DataImportTemplateDto {
  id: string;
  ownerId: string;
  officeId: string | null;
  name: string;
  entityType: string;
  level: TemplateLevel;
  parentMapping: Record<string, string> | null;
  childMapping: Record<string, string> | null;
  isSharedWithOffice: boolean;
  createdAt: string;
  updatedAt: number;
}

export interface CreateTemplateInput {
  name: string;
  entityType: string;
  level?: TemplateLevel;
  parentMapping?: Record<string, string> | null;
  childMapping?: Record<string, string> | null;
  isSharedWithOffice?: boolean;
}

function toDto(row: {
  id: string;
  ownerId: string;
  officeId: string | null;
  name: string;
  entityType: string;
  level: string;
  parentMapping: unknown;
  childMapping: unknown;
  isSharedWithOffice: boolean;
  createdAt: Date;
  updatedAt: number;
}): DataImportTemplateDto {
  return {
    id: row.id,
    ownerId: row.ownerId,
    officeId: row.officeId,
    name: row.name,
    entityType: row.entityType,
    level: row.level as TemplateLevel,
    parentMapping: (row.parentMapping as Record<string, string> | null) ?? null,
    childMapping: (row.childMapping as Record<string, string> | null) ?? null,
    isSharedWithOffice: row.isSharedWithOffice,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt,
  };
}

export async function listMyTemplates(
  ctx: RequestContext,
  ownerId: string,
): Promise<DataImportTemplateDto[]> {
  const rows = await ctx.prisma.data_import_template.findMany({
    where: { ownerId },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(toDto);
}

export async function listOfficeSharedTemplates(
  ctx: RequestContext,
  officeId: string,
): Promise<DataImportTemplateDto[]> {
  const rows = await ctx.prisma.data_import_template.findMany({
    where: { officeId, isSharedWithOffice: true },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(toDto);
}

export async function getTemplate(
  ctx: RequestContext,
  id: string,
): Promise<DataImportTemplateDto> {
  const row = await ctx.prisma.data_import_template.findUnique({ where: { id } });
  if (!row) throw new NotFoundError('template_not_found');
  return toDto(row);
}

export async function createTemplate(
  ctx: RequestContext,
  ownerId: string,
  input: CreateTemplateInput,
): Promise<DataImportTemplateDto> {
  if (!input.name || input.name.length > 255) {
    throw new BadRequestError('invalid_name');
  }

  let officeId: string | null = null;
  if (input.isSharedWithOffice) {
    const owner = await ctx.prisma.user.findUnique({
      where: { id: ownerId },
      select: { id: true },
    });
    if (!owner) throw new NotFoundError('user_not_found');

    const offices = await ctx.prisma.user_office.findMany({
      where: { userId: ownerId },
      select: { officeId: true },
      take: 1,
    });
    const candidate = offices[0]?.officeId;
    if (!candidate) {
      throw new BadRequestError('shared_requires_office');
    }
    officeId = candidate;
  }

  const row = await ctx.prisma.data_import_template.create({
    data: {
      ownerId,
      officeId,
      name: input.name,
      entityType: input.entityType,
      level: input.level ?? 'SINGLE',
      parentMapping: (input.parentMapping ?? null) as Prisma.InputJsonValue,
      childMapping: (input.childMapping ?? null) as Prisma.InputJsonValue,
      isSharedWithOffice: input.isSharedWithOffice ?? false,
      updatedAt: Date.now(),
    },
  });
  return toDto(row);
}

export async function deleteTemplate(
  ctx: RequestContext,
  id: string,
  callerId: string,
  callerRoles: string[],
): Promise<{ ok: true }> {
  const client = ctx.prisma as PrismaClient;
  const existing = await client.data_import_template.findUnique({ where: { id } });
  if (!existing) throw new NotFoundError('template_not_found');

  const isOwner = existing.ownerId === callerId;
  const isAdmin = callerRoles.includes('super_admin') || callerRoles.includes('admin');
  if (!isOwner && !isAdmin) {
    throw new ForbiddenError('template_delete_denied');
  }

  await client.data_import_template.delete({ where: { id } });
  return { ok: true };
}
