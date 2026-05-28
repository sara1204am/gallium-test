import { prisma } from '@/server/prisma';
import { NotFoundError, ForbiddenError } from '@/server/http/errors';

export interface ReportMarketplaceFilters {
  category?: string;
  tags?: string[];
  engine?: string;
  search?: string;
  excludeOwnerId?: string;
  cursor?: string;
  limit?: number;
}

export async function listPublishedTemplates(filters: ReportMarketplaceFilters = {}) {
  const { category, tags, engine, search, excludeOwnerId, cursor, limit = 24 } = filters;

  const rows = await prisma.reportTemplate.findMany({
    where: {
      isPublished: true,
      softDelete: false,
      ...(category ? { category } : {}),
      ...(engine ? { engine } : {}),
      ...(excludeOwnerId ? { ownerId: { not: excludeOwnerId } } : {}),
      ...(search ? { name: { contains: search, mode: 'insensitive' as const } } : {}),
      ...(tags && tags.length > 0 ? { tags: { hasSome: tags } } : {}),
    },
    select: {
      id: true, name: true, description: true, slug: true,
      category: true, tags: true, engine: true, thumbnail: true,
      ownerId: true, createdAt: true, datasources: true,
    },
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1]?.id : undefined };
}

export async function publishReportTemplate(id: string, requesterId: string) {
  const tpl = await prisma.reportTemplate.findUnique({
    where: { id },
    select: { ownerId: true, softDelete: true },
  });
  if (!tpl || tpl.softDelete) throw new NotFoundError('template_not_found');
  if (tpl.ownerId !== requesterId) throw new ForbiddenError('not_owner');

  return prisma.reportTemplate.update({
    where: { id },
    data: { isPublished: true, updatedAt: Date.now() / 1000 },
    select: { id: true, isPublished: true },
  });
}

export async function unpublishReportTemplate(id: string, requesterId: string) {
  const tpl = await prisma.reportTemplate.findUnique({
    where: { id },
    select: { ownerId: true, softDelete: true },
  });
  if (!tpl || tpl.softDelete) throw new NotFoundError('template_not_found');
  if (tpl.ownerId !== requesterId) throw new ForbiddenError('not_owner');

  return prisma.reportTemplate.update({
    where: { id },
    data: { isPublished: false, updatedAt: Date.now() / 1000 },
    select: { id: true, isPublished: true },
  });
}

export async function importReportTemplate(sourceId: string, newOwnerId: string) {
  const source = await prisma.reportTemplate.findUnique({
    where: { id: sourceId },
    select: {
      name: true, description: true, category: true, tags: true, version: true,
      engine: true, canvasJson: true, datasources: true, parameters: true,
      thumbnail: true, requiresSignature: true, signatureReason: true,
    },
  });
  if (!source) throw new NotFoundError('template_not_found');

  const newId = crypto.randomUUID();
  const rawDs = source.datasources as Array<{ type: string }> | null;
  const hasInternalDs = Array.isArray(rawDs) && rawDs.some((ds) => ds.type === 'internal');

  const imported = await prisma.reportTemplate.create({
    data: {
      id: newId,
      name: `${source.name} (copy)`,
      description: source.description,
      slug: `template-${newId}`,
      category: source.category,
      tags: source.tags,
      version: source.version,
      engine: source.engine,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      canvasJson: source.canvasJson as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      datasources: source.datasources as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      parameters: source.parameters as any,
      thumbnail: source.thumbnail,
      requiresSignature: source.requiresSignature,
      signatureReason: source.signatureReason,
      ownerId: newOwnerId,
      isPublished: false,
      updatedAt: Date.now() / 1000,
    },
    select: { id: true, name: true },
  });

  return { ...imported, requiresDatasourceSetup: hasInternalDs };
}

export async function getReportTemplateCategories() {
  const rows = await prisma.reportTemplate.groupBy({
    by: ['category'],
    where: { isPublished: true, softDelete: false },
    _count: true,
    orderBy: { _count: { category: 'desc' } },
  });
  return rows.map((r) => ({ category: r.category, count: r._count }));
}
