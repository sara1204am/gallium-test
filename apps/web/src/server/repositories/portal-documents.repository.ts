// Portal documents repository — pure functions over the `dms` model scoped
// to model='beneficiary' / modelId=beneficiaryId.
// Every write includes beneficiaryId in the WHERE to prevent cross-tenant ops.
import type { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

// ── Selects ────────────────────────────────────────────────────────────────

const DOCUMENT_SELECT = {
  id: true,
  name: true,
  categoryCt: true,
  fileName: true,
  filePath: true,
  fileSize: true,
  fileMime: true,
  createdAt: true,
} as const;

export type PortalDocument = Prisma.dmsGetPayload<{ select: typeof DOCUMENT_SELECT }>;

// ── Queries ────────────────────────────────────────────────────────────────

export async function listDocuments(
  db: Db,
  beneficiaryId: string,
  opts: { page?: number; limit?: number; category?: string } = {},
): Promise<{ items: PortalDocument[]; total: number }> {
  const page = Math.max(1, opts.page ?? 1);
  const limit = Math.min(100, opts.limit ?? 20);
  const skip = (page - 1) * limit;

  const where: Prisma.dmsWhereInput = {
    model: 'beneficiary',
    modelId: beneficiaryId,
    softDelete: false,
    ...(opts.category ? { categoryCt: opts.category } : {}),
  };

  const [items, total] = await Promise.all([
    db.dms.findMany({
      where,
      select: DOCUMENT_SELECT,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    db.dms.count({ where }),
  ]);

  return { items, total };
}

export async function getDocument(
  db: Db,
  documentId: string,
  beneficiaryId: string,
): Promise<PortalDocument | null> {
  return db.dms.findFirst({
    where: {
      id: documentId,
      model: 'beneficiary',
      modelId: beneficiaryId,
      softDelete: false,
    },
    select: DOCUMENT_SELECT,
  });
}

// ── Mutations ──────────────────────────────────────────────────────────────

export interface CreateDocumentData {
  name: string;
  category: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  /** The `dms.userId` FK requires a user id; use the system user or beneficiary's
   *  linked user when available. Phase 7 will resolve this properly — for now
   *  we pass it from the service which reads the system-user id.
   */
  userId: string;
}

export async function createDocument(
  db: Db,
  beneficiaryId: string,
  data: CreateDocumentData,
): Promise<PortalDocument> {
  return db.dms.create({
    data: {
      model: 'beneficiary',
      modelId: beneficiaryId,
      userId: data.userId,
      name: data.name,
      categoryCt: data.category,
      fileName: data.name,
      filePath: data.storagePath,
      fileSize: data.sizeBytes,
      fileMime: data.mimeType,
      softDelete: false,
      updatedAt: Date.now(),
    },
    select: DOCUMENT_SELECT,
  });
}

export async function deleteDocument(
  db: Db,
  documentId: string,
  beneficiaryId: string,
): Promise<boolean> {
  const result = await db.dms.updateMany({
    where: {
      id: documentId,
      model: 'beneficiary',
      modelId: beneficiaryId,
      softDelete: false,
    },
    data: { softDelete: true, updatedAt: Date.now() },
  });
  return result.count > 0;
}
