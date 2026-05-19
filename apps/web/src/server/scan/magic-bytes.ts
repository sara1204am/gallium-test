// Magic-byte validation — the synchronous, blocking gate run at upload confirm
// (LU-2's `confirmFileUpload`). It reads the real file signature from the first
// bytes of the object and rejects a content-type spoof before the file is ever
// served. The async virus scan (the `library-scan` job) runs separately.
//
// `security.md`: "Always validate mime type AND magic bytes (file-type)."
//
// Owned by LU-3. This is the canonical implementation; the real return shape is
// `MagicByteResult` ({ ok, detectedMime?, reason? }). LU-INT (Wave 2) wired the
// `runConfirmPipeline` call site to key off `magicOk.ok`.

// `file-type` v16 (the last CommonJS-compatible major; v17+ is ESM-only).
// v16's API is `fromBuffer` — v17 renamed it to `fileTypeFromBuffer`.
import { fromBuffer as fileTypeFromBuffer } from 'file-type';

/** Library item kind, as stored in `library.type`. */
export type LibraryFileType = 'document' | 'image' | 'audio' | 'video';

export interface MagicByteResult {
  /** `true` when the detected content is consistent with what the client declared. */
  ok: boolean;
  /** The MIME sniffed from the file bytes, when `file-type` recognised it. */
  detectedMime?: string;
  /** A short machine-readable reason when `ok` is `false`. */
  reason?: 'mime_mismatch' | 'type_mismatch';
}

// `file-type` recognises container/binary formats only. Plain-text family
// formats (txt/csv/md/json/xml) have no magic signature, so an undetected
// buffer is accepted for the `document` type rather than rejected.
function mimeFamily(mime: string): string {
  return mime.split('/')[0] ?? '';
}

// Maps a library `type` to the MIME top-level families it may legitimately
// carry. `document` is intentionally broad (PDFs, Office files, archives,
// plain text) — the MIME allowlist at init is the narrower gate.
const TYPE_FAMILIES: Record<LibraryFileType, readonly string[]> = {
  image: ['image'],
  audio: ['audio'],
  video: ['video'],
  document: ['application', 'text'],
};

function isLibraryFileType(value: string): value is LibraryFileType {
  return value === 'document' || value === 'image' || value === 'audio' || value === 'video';
}

/**
 * Validate a file's magic bytes against the client-declared MIME and the
 * library item `type`.
 *
 * @param buf          The first bytes of the object (≈4 KiB is enough; the
 *                     longest signature `file-type` checks is well under 1 KiB).
 * @param declaredMime The `fileMime` the client sent at upload init.
 * @param declaredType The library item `type` (`document` | `image` | `audio` | `video`).
 * @returns `{ ok }`; on `ok: false` a `reason` and any `detectedMime`.
 */
export async function validateMagicBytes(
  buf: Buffer,
  declaredMime: string,
  declaredType: string,
): Promise<MagicByteResult> {
  // An unknown library type cannot be validated against a family — reject.
  if (!isLibraryFileType(declaredType)) {
    return { ok: false, reason: 'type_mismatch' };
  }

  const detected = await fileTypeFromBuffer(buf);

  // No signature — text-family formats. Accept only for `document`.
  if (!detected) {
    if (TYPE_FAMILIES[declaredType].includes('text')) return { ok: true };
    return { ok: false, reason: 'type_mismatch' };
  }

  const detectedMime = detected.mime;

  // The detected MIME must match the client-declared MIME — exactly, or at
  // least at the family level. The declared MIME may be more specific than
  // what `file-type` reports (e.g. a docx is detected as `application/zip`),
  // so a family match is accepted; an outright family mismatch is a spoof.
  if (detectedMime !== declaredMime && mimeFamily(detectedMime) !== mimeFamily(declaredMime)) {
    return { ok: false, detectedMime, reason: 'mime_mismatch' };
  }

  // The detected MIME family must also be valid for the declared library
  // `type` — checked even on an exact MIME match so a `image/png` file
  // declared as an `audio` item is still rejected.
  if (!TYPE_FAMILIES[declaredType].includes(mimeFamily(detectedMime))) {
    return { ok: false, detectedMime, reason: 'type_mismatch' };
  }

  return { ok: true, detectedMime };
}
