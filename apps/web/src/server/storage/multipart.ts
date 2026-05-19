// Multipart (S3/MinIO) upload helper — LU-2
//
// The `Storage` interface is LOCKED (storage.md: "do not add methods to the
// public `Storage` type; introduce a separate helper"). This file provides
// multipart-specific S3 operations by importing `s3Client` directly, without
// touching the locked interface.
//
// Callers: library.service.ts (initMultipartUpload, presignPart, etc.)

import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListPartsCommand,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { s3Client } from './client';
import { storageEnv } from './env';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface UploadPart {
  PartNumber: number;
  ETag: string;
}

export interface CompletedPart {
  partNumber: number;
  etag: string;
}

export interface HeadObjectResult {
  contentLength: number;
  contentType: string | undefined;
}

// ─── Operations ───────────────────────────────────────────────────────────────

/**
 * Initiate an S3 multipart upload. Returns the S3-assigned UploadId.
 */
export async function createMultipartUpload(key: string, mime: string): Promise<string> {
  const resp = await s3Client.send(
    new CreateMultipartUploadCommand({
      Bucket: storageEnv.MINIO_BUCKET,
      Key: key,
      ContentType: mime,
    }),
  );
  if (!resp.UploadId) throw new Error('createMultipartUpload: S3 did not return an UploadId');
  return resp.UploadId;
}

/**
 * Generate a presigned URL for a single `UploadPart` request.
 * @param ttlSec - How long the URL should be valid (seconds). Default 900.
 */
export async function presignUploadPart(
  key: string,
  uploadId: string,
  partNumber: number,
  ttlSec = 900,
): Promise<string> {
  return getSignedUrl(
    s3Client,
    new UploadPartCommand({
      Bucket: storageEnv.MINIO_BUCKET,
      Key: key,
      UploadId: uploadId,
      PartNumber: partNumber,
    }),
    { expiresIn: ttlSec },
  );
}

/**
 * Finalize an S3 multipart upload by assembling the collected ETags.
 * Returns the final object ETag.
 */
export async function completeMultipartUpload(
  key: string,
  uploadId: string,
  parts: CompletedPart[],
): Promise<string> {
  const resp = await s3Client.send(
    new CompleteMultipartUploadCommand({
      Bucket: storageEnv.MINIO_BUCKET,
      Key: key,
      UploadId: uploadId,
      MultipartUpload: {
        Parts: parts.map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })),
      },
    }),
  );
  return resp.ETag?.replaceAll('"', '') ?? '';
}

/**
 * Abort an in-progress multipart upload, releasing any uploaded parts.
 */
export async function abortMultipartUpload(key: string, uploadId: string): Promise<void> {
  await s3Client.send(
    new AbortMultipartUploadCommand({
      Bucket: storageEnv.MINIO_BUCKET,
      Key: key,
      UploadId: uploadId,
    }),
  );
}

/**
 * List the parts that have already been uploaded for a multipart session.
 * Used by the resume flow to determine which parts still need to be uploaded.
 */
export async function listParts(key: string, uploadId: string): Promise<UploadPart[]> {
  const parts: UploadPart[] = [];

  // S3 paginates ListParts at 1 000 parts per response.
  // The AWS SDK uses string for PartNumberMarker/NextPartNumberMarker.
  let partNumberMarkerStr: string | undefined;

  for (;;) {
    const resp = await s3Client.send(
      new ListPartsCommand({
        Bucket: storageEnv.MINIO_BUCKET,
        Key: key,
        UploadId: uploadId,
        ...(partNumberMarkerStr !== undefined ? { PartNumberMarker: partNumberMarkerStr } : {}),
      }),
    );

    for (const p of resp.Parts ?? []) {
      if (p.PartNumber !== undefined && p.ETag) {
        parts.push({ PartNumber: p.PartNumber, ETag: p.ETag });
      }
    }

    if (!resp.IsTruncated) break;
    partNumberMarkerStr = resp.NextPartNumberMarker;
  }

  return parts;
}

/**
 * HEAD a completed object and return its size and content-type.
 * Used by the confirm pipeline to verify the real object size against the
 * client-declared size (security.md §File Uploads: "HeadObject size check").
 */
export async function headObject(key: string): Promise<HeadObjectResult> {
  const resp = await s3Client.send(
    new HeadObjectCommand({ Bucket: storageEnv.MINIO_BUCKET, Key: key }),
  );
  return {
    contentLength: resp.ContentLength ?? 0,
    contentType: resp.ContentType,
  };
}

/**
 * Ranged GET — fetch the first `byteCount` bytes of an object.
 * Used for magic-byte validation (file-type): only the initial bytes are
 * needed and we avoid pulling the whole file into memory.
 *
 * @param byteCount - Number of bytes to read from the start (e.g. 4096).
 * @returns A Buffer containing up to `byteCount` bytes.
 */
export async function getObjectRange(key: string, byteCount: number): Promise<Buffer> {
  const resp = await s3Client.send(
    new GetObjectCommand({
      Bucket: storageEnv.MINIO_BUCKET,
      Key: key,
      Range: `bytes=0-${byteCount - 1}`,
    }),
  );
  if (!resp.Body) throw new Error(`getObjectRange: empty body for key ${key}`);

  // @aws-sdk/client-s3 returns Body as `SdkStreamMixin & Readable` on Node.js.
  // Collect all chunks into a Buffer.
  const chunks: Buffer[] = [];
  for await (const chunk of resp.Body as AsyncIterable<Buffer | Uint8Array>) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}
