import { z } from 'zod';

export const UPLOAD_MAX_BYTES = 100 * 1024 * 1024; // 100 MB

export const ALLOWED_MIME_TYPES = new Set([
  // Documents
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/rtf',
  'application/zip',
  // Text
  'text/plain',
  'text/csv',
  'text/markdown',
  // Images
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'image/tiff',
  // Audio
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'audio/aac',
  // Video
  'video/mp4',
  'video/webm',
  'video/ogg',
]);

export const ALLOWED_EXTENSIONS = new Set([
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'rtf', 'zip',
  'txt', 'csv', 'md',
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'tiff', 'tif',
  'mp3', 'wav', 'ogg', 'aac',
  'mp4', 'webm',
]);

export const fileMimeSchema = z
  .string()
  .min(1)
  .max(100)
  .refine((v) => ALLOWED_MIME_TYPES.has(v), { message: 'File type not allowed.' });

export const fileNameSchema = z
  .string()
  .min(1)
  .max(255)
  .refine(
    (v) => {
      const ext = v.split('.').pop()?.toLowerCase() ?? '';
      return ALLOWED_EXTENSIONS.has(ext);
    },
    { message: 'File extension not allowed.' },
  );

export const fileSizeSchema = z
  .number()
  .int()
  .positive()
  .max(UPLOAD_MAX_BYTES, `File must be under 100 MB.`);
