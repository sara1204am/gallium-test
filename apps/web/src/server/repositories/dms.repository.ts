// Prisma access for the `dms` model. Tier 1 supports list + read + the
// presigned-PUT upload flow. Listing always filters softDelete=false plus
// pending uploads (scanStatus=PENDING) so half-uploaded rows aren't visible
// in the UI until the client confirms. Office-scope filtering lives in the
// service layer (it needs the request user's officeIds claim, not raw DB
// columns).
import type { Prisma, PrismaClient } from '@prisma/client';

const SELECT_LIST = {
  id: true,
  name: true,
  description: true,
  categoryCt: true,
  fileName: true,
  fileMime: true,
  fileSize: true,
  scanStatus: true,
  createdAt: true,
  updatedAt: true,
  model: true,
  modelId: true,
  userId: true,
  officeId: true,
} as const;

export interface ListOpts {
  categoryCt?: string;
  model?: string;
  modelId?: string;
  /** Office-scope allowlist injected by the service layer (multitenancy). */
  officeIds?: string[];
  limit: number;
  offset: number;
}

export async function listAll(prisma: PrismaClient, opts: ListOpts) {
  const where: Prisma.dmsWhereInput = {
    softDelete: false,
    scanStatus: { not: 'PENDING' },
    ...(opts.categoryCt ? { categoryCt: opts.categoryCt } : {}),
    ...(opts.model ? { model: opts.model } : {}),
    ...(opts.modelId ? { modelId: opts.modelId } : {}),
    ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.dms.findMany({
      where,
      select: SELECT_LIST,
      orderBy: { createdAt: 'desc' },
      take: opts.limit,
      skip: opts.offset,
    }),
    prisma.dms.count({ where }),
  ]);
  return { items, total };
}

export async function findById(
  prisma: PrismaClient,
  id: string,
  opts: { officeIds?: string[] } = {},
) {
  return prisma.dms.findFirst({
    where: {
      id,
      softDelete: false,
      // Multitenancy: a scoped caller may only resolve a document inside its
      // office allowlist. `undefined` (admin) skips the filter entirely.
      ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
    },
    select: {
      ...SELECT_LIST,
      filePath: true,
    },
  });
}

// Aggregations for /reports. Three parallel queries (no $transaction needed
// — these are read-only and don't need atomic isolation).
export async function summarize(prisma: PrismaClient) {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [total, last7Days, byCategoryRaw] = await Promise.all([
    prisma.dms.count({ where: { softDelete: false } }),
    prisma.dms.count({ where: { softDelete: false, createdAt: { gte: sevenDaysAgo } } }),
    prisma.dms.groupBy({
      by: ['categoryCt'],
      where: { softDelete: false },
      _count: true,
    }) as unknown as Promise<Array<{ categoryCt: string | null; _count: number }>>,
  ]);
  const byCategory = byCategoryRaw
    .map((r) => ({
      category: r.categoryCt ?? '(uncategorized)',
      count: r._count,
    }))
    .sort((a, b) => b.count - a.count);
  return { total, last7Days, byCategory };
}

export async function logAccess(
  prisma: PrismaClient,
  entry: { userId: string; ip: string; documentId: string; actionType: string; model: string; modelId: string; fileName: string | null; success: boolean },
) {
  const { ip, ...rest } = entry;
  await prisma.dms_log.create({
    data: { ...rest, ipAddress: ip },
  });
}

// ─── Write path ──────────────────────────────────────────────────────────────

export interface CreatePendingInput {
  userId: string;
  name: string;
  fileName: string;
  filePath: string; // storage key
  fileMime: string;
  fileSize: number;
  categoryCt?: string;
  description?: string;
  model: string;
  modelId: string;
  officeId?: string;
}

export async function createPending(prisma: PrismaClient, input: CreatePendingInput) {
  return prisma.dms.create({
    data: {
      userId: input.userId,
      name: input.name,
      fileName: input.fileName,
      filePath: input.filePath,
      fileMime: input.fileMime,
      fileSize: input.fileSize,
      categoryCt: input.categoryCt ?? null,
      description: input.description ?? null,
      model: input.model,
      modelId: input.modelId,
      officeId: input.officeId ?? null,
      scanStatus: 'PENDING',
      updatedAt: Date.now(),
    },
    select: { id: true, filePath: true, userId: true },
  });
}

export async function markUploaded(prisma: PrismaClient, id: string, scanStatus: 'CLEAN' | 'INFECTED' = 'CLEAN') {
  return prisma.dms.update({
    where: { id },
    data: { scanStatus, updatedAt: Date.now() },
    select: { id: true, filePath: true, scanStatus: true },
  });
}

export async function softDeleteDms(prisma: PrismaClient, id: string) {
  return prisma.dms.update({
    where: { id },
    data: { softDelete: true, updatedAt: Date.now() },
    select: { id: true },
  });
}

export async function restoreDms(prisma: PrismaClient, id: string) {
  return prisma.dms.update({
    where: { id },
    data: { softDelete: false, updatedAt: Date.now() },
    select: { id: true },
  });
}

export async function findByIdIncludeDeleted(
  prisma: PrismaClient,
  id: string,
  opts: { officeIds?: string[] } = {},
) {
  return prisma.dms.findFirst({
    where: {
      id,
      ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
    },
    select: {
      ...SELECT_LIST,
      filePath: true,
      softDelete: true,
    },
  });
}

// Owner check helper — service-layer enforces non-admin scope.
export async function findOwnedById(prisma: PrismaClient, id: string, ownerId: string) {
  return prisma.dms.findFirst({
    where: { id, userId: ownerId, softDelete: false },
    select: { id: true, filePath: true, fileMime: true, fileSize: true, scanStatus: true, fileName: true, model: true, modelId: true },
  });
}
