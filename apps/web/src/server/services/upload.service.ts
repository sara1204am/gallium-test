// upload.service.ts (UPL-005) — presign targets for the Sync v2 upload queue.
//
// The Sync v2 upload path (online flow + offline upload worker) PUTs file bytes
// directly to MinIO/S3 against a presigned URL the server mints here. Files over
// `PRESIGN_MULTIPART_THRESHOLD` get an S3 multipart `uploadId` + a part-URL
// template the client fills in per chunk; smaller files get a single PUT URL.
//
// This is distinct from the legacy library upload flow (`library.service.ts`),
// which also creates the library row. This route only presigns: the entity row
// is created via the normal sync op (F6), and the key is namespaced by
// entityType/entityId so the reconciliation worker can match the object later.
import { randomUUID } from 'node:crypto';
import type { PresignRequest, PresignResponse } from '@ga10/shared';
import { PRESIGN_CHUNK_SIZE, PRESIGN_MULTIPART_THRESHOLD } from '@ga10/shared';
import type { AccessClaims } from '@/server/auth/jwt';
import type { RequestContext } from '@/server/http/context';
import { createMultipartUpload, presignUploadPart } from '@/server/storage/multipart';
import { storage } from '@/server/storage/storage';

/** Presigned-URL lifetime (seconds). */
const PRESIGN_TTL_SEC = 3600;

/**
 * Strip path separators and unsafe characters from a client-supplied filename.
 * Mirrors `library.service.ts` so storage keys stay POSIX-safe (storage.md:
 * "never use user-controlled paths verbatim").
 */
function sanitizeFileName(name: string): string {
  return name.replace(/[\\/]/g, '_').replace(/[^\w.-]/g, '_').slice(0, 100);
}

/**
 * Build a presign target for `input`. `claims` scopes the upload to the caller's
 * tenant context (the office check is enforced by the sync op that creates the
 * entity row; here we only key by entityType/entityId).
 */
export async function presign(
  _ctx: RequestContext,
  _claims: AccessClaims,
  input: PresignRequest,
): Promise<PresignResponse> {
  const safeName = sanitizeFileName(input.fileName);
  const key = `${input.entityType}/${input.entityId}/${randomUUID()}-${safeName}`;
  const expiresAt = new Date(Date.now() + PRESIGN_TTL_SEC * 1000).toISOString();

  if (input.fileSize > PRESIGN_MULTIPART_THRESHOLD) {
    const uploadId = await createMultipartUpload(key, input.fileMime);
    // The client presigns each part separately (UploadPart needs the part
    // number baked into the signature); we hand back a discoverable template so
    // the client knows where to append `&partNumber=N`.
    const partUrl = await presignUploadPart(key, uploadId, 1, PRESIGN_TTL_SEC);
    return {
      key,
      url: partUrl,
      method: 'PUT',
      headers: {},
      expiresAt,
      multipart: true,
      chunkSize: PRESIGN_CHUNK_SIZE,
      uploadId,
    };
  }

  const url = await storage.presign(key, 'put', PRESIGN_TTL_SEC);
  return {
    key,
    url,
    method: 'PUT',
    headers: { 'content-type': input.fileMime },
    expiresAt,
    multipart: false,
  };
}
