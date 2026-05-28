/**
 * translation_key repository — Phase 2.
 *
 * Pure functions. All take `PrismaClient | Prisma.TransactionClient` as the
 * first arg so services can wrap calls in a transaction.
 *
 * Indexes used (see schema.prisma `model translation_key`):
 *   - unique `keyPath`, unique `code` for the check-unique fast path
 *   - `groupId`, `isOrphaned`, `isShared` for filter performance
 *
 * The list query is paginated, filtered, and sorted server-side so the
 * `<DataTable lazy>` in the UI never has to fetch more than one page.
 */
import type { Prisma, PrismaClient, translation_key, TranslationValueStatus } from '@prisma/client';

export type Tx = PrismaClient | Prisma.TransactionClient;

export type KeyStatusFilter = 'all' | 'Complete' | 'Incomplete' | 'Draft' | 'Orphaned';

export interface ListKeysParams {
  page: number;
  pageSize: number;
  search?: string;
  namespace?: string;
  status?: KeyStatusFilter;
  missingLang?: string;
  orphaned?: boolean;
  groupId?: string;
  /**
   * When set, restrict to keys with at least one AI-generated value pending
   * review (FR-UX-15). Combine with `missingLang` to scope to one language.
   */
  needsReview?: boolean;
  /** When set, restrict to keys with a value in this lang needing review. */
  needsReviewLang?: string;
}

/** Build the Prisma `where` clause shared by list+count. */
function buildWhere(params: ListKeysParams): Prisma.translation_keyWhereInput {
  const where: Prisma.translation_keyWhereInput = {};
  if (params.namespace && params.namespace !== 'all') {
    where.keyPath = { startsWith: `${params.namespace}.` };
  }
  if (params.orphaned === true) where.isOrphaned = true;
  if (params.groupId) where.groupId = params.groupId;
  if (params.search) {
    const s = params.search.trim();
    if (s.length > 0) {
      where.OR = [
        { keyPath: { contains: s, mode: 'insensitive' } },
        { code: { contains: s, mode: 'insensitive' } },
        { values: { some: { value: { contains: s, mode: 'insensitive' } } } },
      ];
    }
  }
  if (params.missingLang && params.missingLang !== 'all') {
    // "Missing" means: either no row OR an empty-string value for that lang.
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
      {
        OR: [
          { values: { none: { language: { code: params.missingLang } } } },
          { values: { some: { language: { code: params.missingLang }, value: '' } } },
        ],
      },
    ];
  }
  if (params.needsReview === true && params.needsReviewLang) {
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
      {
        values: {
          some: {
            language: { code: params.needsReviewLang },
            isAiGenerated: true,
            needsReview: true,
          },
        },
      },
    ];
  } else if (params.needsReview === true) {
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
      { values: { some: { isAiGenerated: true, needsReview: true } } },
    ];
  }
  return where;
}

export async function list(tx: Tx, params: ListKeysParams) {
  const skip = (params.page - 1) * params.pageSize;
  const where = buildWhere(params);
  const [rows, total] = await Promise.all([
    tx.translation_key.findMany({
      where,
      include: {
        values: { include: { language: { select: { code: true } } } },
        group: { select: { id: true, name: true } },
      },
      orderBy: [{ keyPath: 'asc' }],
      skip,
      take: params.pageSize,
    }),
    tx.translation_key.count({ where }),
  ]);
  return { rows, total };
}

export function getById(tx: Tx, id: string) {
  return tx.translation_key.findUnique({
    where: { id },
    include: {
      values: { include: { language: true } },
      group: true,
    },
  });
}

export function getByKeyPath(tx: Tx, keyPath: string) {
  return tx.translation_key.findUnique({ where: { keyPath } });
}

export function getByCode(tx: Tx, code: string) {
  return tx.translation_key.findUnique({ where: { code } });
}

export function listByNamespace(tx: Tx, namespace: string, limit = 20) {
  return tx.translation_key.findMany({
    where: { keyPath: { startsWith: `${namespace}.` } },
    orderBy: { keyPath: 'asc' },
    take: limit,
    include: { values: { include: { language: { select: { code: true } } } } },
  });
}

export function create(tx: Tx, data: Prisma.translation_keyUncheckedCreateInput) {
  return tx.translation_key.create({ data });
}

export function update(tx: Tx, id: string, data: Prisma.translation_keyUncheckedUpdateInput) {
  return tx.translation_key.update({ where: { id }, data });
}

export function remove(tx: Tx, id: string) {
  return tx.translation_key.delete({ where: { id } });
}

export function removeMany(tx: Tx, ids: string[]) {
  return tx.translation_key.deleteMany({ where: { id: { in: ids } } });
}

/** Count keys by `status` aggregate — used by the publish-diff summary. */
export async function countByValueStatus(
  tx: Tx,
  status: TranslationValueStatus,
): Promise<number> {
  return tx.translation_value.count({ where: { status } });
}

export type TranslationKeyRow = translation_key;
