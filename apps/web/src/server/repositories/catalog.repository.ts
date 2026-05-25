import type { PrismaClient } from '@prisma/client';

// ─── Types ───────────────────────────────────────────────────────────────────

export type CatalogRow = {
  id: string;
  code: string;
  name: string | null;
  nameTranslations: Record<string, string> | null;
  description: string | null;
  descriptionTranslations: Record<string, string> | null;
  officeId: string | null;
  parentCatalogId: string | null;
  sortOrder: number | null;
  icon: string | null;
  softDelete: boolean | null;
  createdAt: Date | null;
  _count: { items: number };
  dependsOn: Array<{ parent: { id: string; code: string; name: string | null } }>;
};

export type CatalogItemRow = {
  id: string;
  catalogId: string;
  code: string;
  label: string | null;
  labelTranslations: Record<string, string> | null;
  parentItemId: string | null;
  sortOrder: number | null;
  active: boolean;
  softDelete: boolean | null;
  objectField: unknown;
  createdAt: Date | null;
};

// ─── Catalog queries ──────────────────────────────────────────────────────────

const CATALOG_SELECT = {
  id: true,
  code: true,
  name: true,
  nameTranslations: true,
  description: true,
  descriptionTranslations: true,
  officeId: true,
  parentCatalogId: true,
  sortOrder: true,
  icon: true,
  softDelete: true,
  createdAt: true,
  _count: { select: { items: true } },
  dependsOn: {
    select: { parent: { select: { id: true, code: true, name: true } } },
  },
} as const;

export async function findAllCatalogs(
  prisma: PrismaClient,
): Promise<CatalogRow[]> {
  return prisma.catalog.findMany({
    where: { softDelete: false },
    select: CATALOG_SELECT,
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { code: 'asc' }],
  }) as unknown as Promise<CatalogRow[]>;
}

export async function findCatalogById(
  prisma: PrismaClient,
  id: string,
): Promise<CatalogRow | null> {
  return prisma.catalog.findFirst({
    where: { id, softDelete: false },
    select: CATALOG_SELECT,
  }) as unknown as Promise<CatalogRow | null>;
}

export async function findCatalogByCode(
  prisma: PrismaClient,
  code: string,
): Promise<CatalogRow | null> {
  return prisma.catalog.findFirst({
    where: { code, softDelete: false },
    select: CATALOG_SELECT,
  }) as unknown as Promise<CatalogRow | null>;
}

export async function checkCatalogCodeExists(
  prisma: PrismaClient,
  code: string,
  excludeId?: string,
): Promise<boolean> {
  const row = await prisma.catalog.findFirst({
    where: { code, softDelete: false, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true },
  });
  return row !== null;
}

export async function createCatalog(
  prisma: PrismaClient,
  data: {
    code: string;
    name?: string;
    nameTranslations?: Record<string, string>;
    description?: string;
    descriptionTranslations?: Record<string, string>;
    officeId?: string;
    parentCatalogId?: string | null;
    sortOrder?: number;
    icon?: string | null;
  },
): Promise<CatalogRow> {
  return prisma.catalog.create({
    data: {
      code: data.code,
      name: data.name,
      nameTranslations: data.nameTranslations as never,
      description: data.description,
      descriptionTranslations: data.descriptionTranslations as never,
      officeId: data.officeId,
      parentCatalogId: data.parentCatalogId,
      sortOrder: data.sortOrder ?? 0,
      icon: data.icon,
      updatedAt: Date.now(),
    },
    select: CATALOG_SELECT,
  }) as unknown as Promise<CatalogRow>;
}

export async function updateCatalog(
  prisma: PrismaClient,
  id: string,
  data: Partial<{
    name: string;
    nameTranslations: Record<string, string>;
    description: string;
    descriptionTranslations: Record<string, string>;
    officeId: string | null;
    parentCatalogId: string | null;
    sortOrder: number;
    icon: string | null;
  }>,
): Promise<CatalogRow> {
  return prisma.catalog.update({
    where: { id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.nameTranslations !== undefined && { nameTranslations: data.nameTranslations as never }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.descriptionTranslations !== undefined && { descriptionTranslations: data.descriptionTranslations as never }),
      ...('officeId' in data && { officeId: data.officeId }),
      ...('parentCatalogId' in data && { parentCatalogId: data.parentCatalogId }),
      ...(data.sortOrder !== undefined && { sortOrder: data.sortOrder }),
      ...('icon' in data && { icon: data.icon }),
      updatedAt: Date.now(),
    },
    select: CATALOG_SELECT,
  }) as unknown as Promise<CatalogRow>;
}

export async function softDeleteCatalog(
  prisma: PrismaClient,
  id: string,
): Promise<void> {
  await prisma.catalog.update({
    where: { id },
    data: { softDelete: true, updatedAt: Date.now() },
  });
}

// ─── Dependency queries ───────────────────────────────────────────────────────

export async function addCatalogDependency(
  prisma: PrismaClient,
  childId: string,
  parentId: string,
): Promise<void> {
  await prisma.catalog_dependency.upsert({
    where: { childId_parentId: { childId, parentId } },
    create: { childId, parentId },
    update: {},
  });
}

export async function removeCatalogDependency(
  prisma: PrismaClient,
  childId: string,
  parentId: string,
): Promise<void> {
  await prisma.catalog_dependency.deleteMany({ where: { childId, parentId } });
}

// ─── Tree / structure queries ──────────────────────────────────────────────────

export async function reorderCatalogTree(
  prisma: PrismaClient,
  nodes: Array<{ id: string; parentCatalogId: string | null; sortOrder: number }>,
): Promise<number> {
  const operations = nodes.map((node) =>
    prisma.catalog.update({
      where: { id: node.id },
      data: {
        parentCatalogId: node.parentCatalogId,
        sortOrder: node.sortOrder,
        updatedAt: Date.now(),
      },
      select: { id: true },
    }),
  );
  const results = await prisma.$transaction(operations);
  return results.length;
}

export async function findCatalogOverlap(
  prisma: PrismaClient,
  catalogId: string,
): Promise<
  Array<{ catalogId: string; code: string; name: string | null; count: number; sharedCodes: string[] }>
> {
  const myItems = await prisma.catalog_item.findMany({
    where: { catalogId, softDelete: false },
    select: { code: true },
  });
  const myCodes = myItems.map((i) => i.code);
  if (myCodes.length === 0) return [];

  const others = await prisma.catalog_item.findMany({
    where: {
      catalogId: { not: catalogId },
      softDelete: false,
      code: { in: myCodes },
    },
    select: {
      code: true,
      catalogId: true,
      catalog: { select: { code: true, name: true } },
    },
  });

  const grouped = new Map<
    string,
    { catalogId: string; code: string; name: string | null; sharedCodes: Set<string> }
  >();
  for (const row of others) {
    let entry = grouped.get(row.catalogId);
    if (!entry) {
      entry = {
        catalogId: row.catalogId,
        code: row.catalog?.code ?? '',
        name: row.catalog?.name ?? null,
        sharedCodes: new Set<string>(),
      };
      grouped.set(row.catalogId, entry);
    }
    entry.sharedCodes.add(row.code);
  }

  return Array.from(grouped.values())
    .map((entry) => ({
      catalogId: entry.catalogId,
      code: entry.code,
      name: entry.name,
      count: entry.sharedCodes.size,
      sharedCodes: Array.from(entry.sharedCodes),
    }))
    .filter((entry) => entry.count >= 2 || entry.count / myCodes.length >= 0.5)
    .sort((a, b) => b.count - a.count);
}

// ─── Item queries ─────────────────────────────────────────────────────────────

const ITEM_SELECT = {
  id: true,
  catalogId: true,
  code: true,
  label: true,
  labelTranslations: true,
  parentItemId: true,
  sortOrder: true,
  active: true,
  softDelete: true,
  objectField: true,
  createdAt: true,
} as const;

export async function findItemsByCatalog(
  prisma: PrismaClient,
  catalogId: string,
  opts: { parentItemId?: string | null; activeOnly?: boolean } = {},
): Promise<CatalogItemRow[]> {
  const where: Record<string, unknown> = { catalogId, softDelete: false };
  if (opts.activeOnly) where.active = true;
  if (opts.parentItemId !== undefined) {
    where.parentItemId = opts.parentItemId;
  }
  return prisma.catalog_item.findMany({
    where,
    select: ITEM_SELECT,
    orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }, { code: 'asc' }],
  }) as unknown as Promise<CatalogItemRow[]>;
}

export async function findItemById(
  prisma: PrismaClient,
  id: string,
): Promise<CatalogItemRow | null> {
  return prisma.catalog_item.findFirst({
    where: { id, softDelete: false },
    select: ITEM_SELECT,
  }) as unknown as Promise<CatalogItemRow | null>;
}

export async function checkItemCodeExists(
  prisma: PrismaClient,
  catalogId: string,
  code: string,
  excludeId?: string,
): Promise<boolean> {
  const row = await prisma.catalog_item.findFirst({
    where: {
      catalogId,
      code,
      softDelete: false,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true },
  });
  return row !== null;
}

export async function createItem(
  prisma: PrismaClient,
  data: {
    catalogId: string;
    code: string;
    label?: string;
    labelTranslations?: Record<string, string>;
    parentItemId?: string;
    sortOrder?: number;
    objectField?: unknown;
  },
): Promise<CatalogItemRow> {
  return prisma.catalog_item.create({
    data: {
      catalogId: data.catalogId,
      code: data.code,
      label: data.label,
      labelTranslations: data.labelTranslations as never,
      parentItemId: data.parentItemId,
      sortOrder: data.sortOrder ?? 0,
      objectField: data.objectField as never,
      updatedAt: Date.now(),
    },
    select: ITEM_SELECT,
  }) as unknown as Promise<CatalogItemRow>;
}

export async function updateItem(
  prisma: PrismaClient,
  id: string,
  data: Partial<{
    code: string;
    label: string;
    labelTranslations: Record<string, string>;
    parentItemId: string | null;
    sortOrder: number;
    active: boolean;
    objectField: unknown;
  }>,
): Promise<CatalogItemRow> {
  return prisma.catalog_item.update({
    where: { id },
    data: {
      ...(data.code !== undefined && { code: data.code }),
      ...(data.label !== undefined && { label: data.label }),
      ...(data.labelTranslations !== undefined && { labelTranslations: data.labelTranslations as never }),
      ...('parentItemId' in data && { parentItemId: data.parentItemId }),
      ...(data.sortOrder !== undefined && { sortOrder: data.sortOrder }),
      ...(data.active !== undefined && { active: data.active }),
      ...(data.objectField !== undefined && { objectField: data.objectField as never }),
      updatedAt: Date.now(),
    },
    select: ITEM_SELECT,
  }) as unknown as Promise<CatalogItemRow>;
}

export async function softDeleteItem(prisma: PrismaClient, id: string): Promise<void> {
  await prisma.catalog_item.update({
    where: { id },
    data: { softDelete: true, updatedAt: Date.now() },
  });
}
