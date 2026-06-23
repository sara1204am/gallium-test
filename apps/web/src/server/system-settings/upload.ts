import { randomUUID } from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import DOMPurify from 'isomorphic-dompurify';
import { ValidationError } from '../http/errors';
import { storage } from '../storage';
import {
  UPLOAD_ALLOWED_MIMES,
  UPLOAD_MAX_BYTES,
  type UploadField,
} from './constants';

const FIELD_TO_FOLDER: Record<UploadField, string> = {
  logoH: 'system/logo-h',
  logoV: 'system/logo-v',
  favicon: 'system/favicon',
  loginImage: 'system/login-images',
};

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
}

export interface UploadResult {
  key: string;
}

export async function uploadSystemAsset(
  field: UploadField,
  filename: string,
  buffer: Buffer,
  declaredMime: string,
  // Branding upload size cap in bytes. Defaults to the code constant (D8); the
  // route passes the runtime `upload_max_bytes_branding` value when available.
  maxBytes: number = UPLOAD_MAX_BYTES,
): Promise<UploadResult> {
  if (buffer.byteLength > maxBytes) {
    throw new ValidationError({ error: 'file_too_large', maxBytes });
  }
  if (!(UPLOAD_ALLOWED_MIMES as readonly string[]).includes(declaredMime)) {
    throw new ValidationError({ error: 'mime_not_allowed' });
  }

  let actualMime = declaredMime;
  let uploadBuffer = buffer;
  if (declaredMime !== 'image/svg+xml') {
    const detected = await fileTypeFromBuffer(buffer);
    if (!detected) throw new ValidationError({ error: 'cannot_detect_mime' });
    if (!(UPLOAD_ALLOWED_MIMES as readonly string[]).includes(detected.mime)) {
      throw new ValidationError({ error: 'mime_not_allowed' });
    }
    if (declaredMime !== detected.mime) {
      throw new ValidationError({ error: 'mime_mismatch' });
    }
    actualMime = detected.mime;
  } else {
    // SVG sanitization via isomorphic-dompurify
    const svgText = buffer.toString('utf-8');
    const clean = DOMPurify.sanitize(svgText, {
      USE_PROFILES: { svg: true, svgFilters: true },
    });
    uploadBuffer = Buffer.from(clean, 'utf-8');
  }

  const safe = sanitizeFilename(filename);
  const key = `${FIELD_TO_FOLDER[field]}/${randomUUID()}-${safe}`;
  await storage.put(key, uploadBuffer, actualMime);
  return { key };
}

export async function deleteSystemAsset(key: string): Promise<void> {
  await storage.delete(key);
}
