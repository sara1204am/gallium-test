// Portal documents service — wraps portal-documents.repository with business
// logic. Validates file metadata (mime type, size ≤10MB).
// Actual file storage (MinIO) is a Phase 7 TODO — only the DB row is created.
import { BadRequestError, NotFoundError } from '@/server/http/errors';
import { DOCUMENT_MAX_BYTES, DOCUMENT_MIME_TYPES } from '@ga10/shared/schemas/portal';
import {
  listDocuments,
  getDocument,
  createDocument,
  deleteDocument,
  type PortalDocument,
} from '@/server/repositories/portal-documents.repository';
import { prisma } from '@/server/prisma';

// ── List ───────────────────────────────────────────────────────────────────

export async function listBeneficiaryDocuments(
  beneficiaryId: string,
  opts: { page?: number; limit?: number; category?: string } = {},
): Promise<{ items: PortalDocument[]; total: number; page: number; limit: number }> {
  const page = Math.max(1, opts.page ?? 1);
  const limit = Math.min(50, opts.limit ?? 20);
  const { items, total } = await listDocuments(prisma, beneficiaryId, { ...opts, page, limit });
  return { items, total, page, limit };
}

// ── Get single ─────────────────────────────────────────────────────────────

export async function getBeneficiaryDocument(
  documentId: string,
  beneficiaryId: string,
): Promise<PortalDocument> {
  const doc = await getDocument(prisma, documentId, beneficiaryId);
  if (!doc) throw new NotFoundError('document_not_found');
  return doc;
}

// ── Upload ─────────────────────────────────────────────────────────────────

export interface UploadDocumentInput {
  name: string;
  categoryCt: string;
  mimeType: string;
  sizeBytes: number;
  /** Placeholder storage path — MinIO upload wired in Phase 7. */
  storagePath?: string;
  /** System user id for the dms.userId FK. */
  userId: string;
}

export async function uploadDocument(
  beneficiaryId: string,
  input: UploadDocumentInput,
): Promise<PortalDocument> {
  // Validate mime type.
  const allowedMimes: readonly string[] = DOCUMENT_MIME_TYPES;
  if (!allowedMimes.includes(input.mimeType)) {
    throw new BadRequestError('document_invalid_mime', {
      allowed: DOCUMENT_MIME_TYPES,
    });
  }

  // Validate size.
  if (input.sizeBytes > DOCUMENT_MAX_BYTES) {
    throw new BadRequestError('document_too_large', {
      maxBytes: DOCUMENT_MAX_BYTES,
    });
  }

  // TODO (Phase 7): upload file bytes to MinIO and replace storagePath.
  const storagePath = input.storagePath ?? `portal/beneficiary/${beneficiaryId}/${Date.now()}_placeholder`;

  return createDocument(prisma, beneficiaryId, {
    name: input.name,
    category: input.categoryCt,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    storagePath,
    userId: input.userId,
  });
}

// ── Delete ─────────────────────────────────────────────────────────────────

export async function deleteBeneficiaryDocument(
  documentId: string,
  beneficiaryId: string,
): Promise<void> {
  const deleted = await deleteDocument(prisma, documentId, beneficiaryId);
  if (!deleted) throw new NotFoundError('document_not_found');
}
