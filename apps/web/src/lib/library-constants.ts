// Library module visual mappings & constants.
//
// Authoritative values are taken from tmp/library/CLAUDE.md §5 and the prototype
// tmp/library/library-data.js. These intentional design colors are the only
// permitted hardcoded hex values in the Library UI (format/category/type badges);
// everything else flows through the `--lib-*` / `--color-*` token system.

import type { LibraryType } from '@/lib/api/library';

/** Background + foreground colors for the format badge, keyed by uppercase format. */
export const FORMAT_COLORS: Record<string, { bg: string; color: string }> = {
  PDF: { bg: '#fee2e2', color: '#b91c1c' },
  DOCX: { bg: '#dbeafe', color: '#1d4ed8' },
  XLSX: { bg: '#dcfce7', color: '#15803d' },
  MP4: { bg: '#ede9fe', color: '#7c3aed' },
  MOV: { bg: '#ede9fe', color: '#7c3aed' },
  PNG: { bg: '#ffedd5', color: '#c2410c' },
  JPG: { bg: '#ffedd5', color: '#c2410c' },
  ZIP: { bg: '#f1f5f9', color: '#475569' },
  SVG: { bg: '#fce7f3', color: '#be185d' },
};

/** Dot color for each category, keyed by category label. */
export const CATEGORY_COLORS: Record<string, string> = {
  Finance: '#10b981',
  Design: '#8b5cf6',
  HR: '#ec4899',
  Product: '#3b82f6',
  Marketing: '#f97316',
  Engineering: '#14b8a6',
  Legal: '#eab308',
  Research: '#06b6d4',
  IT: '#64748b',
  Company: '#6366f1',
  Facilities: '#f59e0b',
};

/** Icon name, label, and colors for each resource type. */
export interface TypeMeta {
  icon: string;
  label: string;
  color: string;
  bg: string;
}

export const TYPE_META: Record<LibraryType, TypeMeta> = {
  document: { icon: 'file', label: 'Document', color: '#3b82f6', bg: '#dbeafe' },
  link: { icon: 'link', label: 'Link', color: '#8b5cf6', bg: '#ede9fe' },
  video: { icon: 'video', label: 'Video', color: '#ef4444', bg: '#fee2e2' },
  image: { icon: 'image', label: 'Image', color: '#f59e0b', bg: '#fef3c7' },
  audio: { icon: 'music', label: 'Audio', color: '#10b981', bg: '#d1fae5' },
  embed: { icon: 'package', label: 'Embed', color: '#6366f1', bg: '#e0e7ff' },
};

/** Fields the list can be sorted by. */
export type SortField =
  | 'name'
  | 'dateAdded'
  | 'lastAccessed'
  | 'size'
  | 'viewCount'
  | 'downloadCount';

export interface SortOption {
  value: SortField;
  label: string;
}

export const SORT_OPTIONS: SortOption[] = [
  { value: 'name', label: 'Name' },
  { value: 'dateAdded', label: 'Date Added' },
  { value: 'lastAccessed', label: 'Last Accessed' },
  { value: 'size', label: 'File Size' },
  { value: 'viewCount', label: 'Most Viewed' },
  { value: 'downloadCount', label: 'Most Downloaded' },
];
