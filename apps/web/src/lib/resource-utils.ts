// Derived display utilities for the Library module.
//
// Formulas are authoritative per tmp/library/CLAUDE.md §4.3 / library-data.js.
// NOTE on dates: do NOT add a date formatter here. The project already ships a
// deterministic, hydration-safe `formatDate` in `@/lib/format/datetime`; use it
// directly in components instead of duplicating the logic.

import type { LibraryItem } from '@/lib/api/library';

/**
 * Format a byte count as a human-readable size (e.g. `2.3 MB`).
 * Returns `—` for null/undefined (no known size — e.g. links).
 */
export function formatBytes(n: number | null): string {
  if (n === null || n === undefined) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1_048_576) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1_073_741_824) return `${(n / 1_048_576).toFixed(1)} MB`;
  return `${(n / 1_073_741_824).toFixed(1)} GB`;
}

/** True when a resource was added within the last 7 days (drives the NEW badge). */
export function isNewResource(dateAdded: string): boolean {
  return Date.now() - new Date(dateAdded).getTime() < 7 * 24 * 60 * 60 * 1000;
}

/**
 * Popularity score (0–100) from view + download counts.
 * Accepts the real `LibraryItem` shape (only `viewCount` / `downloadCount` used).
 */
export function getPopularity(r: Pick<LibraryItem, 'viewCount' | 'downloadCount'>): number {
  return Math.min(100, Math.round((r.viewCount * 0.6 + r.downloadCount * 2) / 4));
}

/**
 * Map a MIME type to an uppercase format label, used as a fallback when the
 * filename has no usable extension. Covers the formats the badge palette knows
 * (FORMAT_COLORS) plus a few common synonyms.
 */
const MIME_FORMAT_MAP: Record<string, string> = {
  'application/pdf': 'PDF',
  'application/msword': 'DOC',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
  'application/vnd.ms-excel': 'XLS',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'XLSX',
  'application/vnd.ms-powerpoint': 'PPT',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PPTX',
  'application/zip': 'ZIP',
  'application/x-zip-compressed': 'ZIP',
  'application/gzip': 'GZIP',
  'text/plain': 'TXT',
  'text/csv': 'CSV',
  'text/markdown': 'MD',
  'text/html': 'HTML',
  'application/json': 'JSON',
  'image/png': 'PNG',
  'image/jpeg': 'JPG',
  'image/gif': 'GIF',
  'image/svg+xml': 'SVG',
  'image/webp': 'WEBP',
  'video/mp4': 'MP4',
  'video/quicktime': 'MOV',
  'video/webm': 'WEBM',
  'audio/mpeg': 'MP3',
  'audio/wav': 'WAV',
  'audio/ogg': 'OGG',
};

/**
 * Derive an uppercase format label for an item. The real data model has no
 * `format` column, so we infer it from the filename extension first, then fall
 * back to a MIME→format map. Returns `null` when neither yields a format
 * (e.g. links, or files with no extension and an unknown MIME).
 */
export function deriveFormat(fileName: string | null, fileMime: string | null): string | null {
  if (fileName) {
    const dot = fileName.lastIndexOf('.');
    if (dot > 0 && dot < fileName.length - 1) {
      const ext = fileName.slice(dot + 1).trim();
      if (ext && /^[a-z0-9]+$/i.test(ext)) {
        const upper = ext.toUpperCase();
        // Normalize the most common synonym so it matches FORMAT_COLORS.
        return upper === 'JPEG' ? 'JPG' : upper;
      }
    }
  }
  if (fileMime) {
    const base = fileMime.toLowerCase().split(';')[0]?.trim();
    const mapped = base ? MIME_FORMAT_MAP[base] : undefined;
    if (mapped) return mapped;
  }
  return null;
}
