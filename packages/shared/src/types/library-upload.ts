// Library Direct File Upload — shared TypeScript contract.
//
// Produced by LU-0 (Library Upload foundation, Wave 0). Every Wave-1 agent
// codes against these types: the upload API + service (LU-2), the upload UI
// dialog/hook/chunked client (LU-4), and the scan worker job (LU-3) all import
// from here via `@ga10/shared`.

/**
 * Size threshold (bytes) above which the client uses the multipart/resumable
 * upload flow instead of the single-PUT flow. Default 16 MiB. Env-tunable on
 * the server; both API and UI import this default so the switch point matches.
 */
export const MULTIPART_THRESHOLD = 16777216; // 16 * 1024 * 1024

/**
 * Default part size (bytes) for multipart uploads. Default 8 MiB. S3/MinIO
 * requires every part except the last to be ≥ 5 MiB.
 */
export const MULTIPART_PART_SIZE = 8388608; // 8 * 1024 * 1024

/** Client → server: start a multipart/resumable upload. */
export interface MultipartInitInput {
  name: string;
  description?: string;
  type: 'document' | 'image' | 'audio' | 'video';
  fileName: string;
  fileMime: string;
  fileSize: number;
  categoryCt?: string;
  tags?: string[];
  officeId?: string;
}

/** Server → client: a created multipart session. */
export interface MultipartSession {
  sessionId: string;
  libraryId: string;
  partSize: number;
  totalParts: number;
  expiresInSec: number;
}

/** Server → client: a presigned URL for one part. */
export interface MultipartPartUrl {
  partNumber: number;
  uploadUrl: string;
}

/** Client → server: the ETags collected from each UploadPart response. */
export interface MultipartCompleteInput {
  parts: Array<{ partNumber: number; etag: string }>;
}

/** Server → client: resume state. */
export interface MultipartStatus {
  status: 'active' | 'completed' | 'aborted' | 'expired';
  uploadedParts: number[];
  totalParts: number;
}

/** BullMQ `library-scan` job payload. */
export interface LibraryScanJobData {
  libraryId: string;
  fileKey: string;
  fileName: string;
  userId: string;
}
