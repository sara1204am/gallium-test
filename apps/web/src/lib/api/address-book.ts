import { repoGetMany, repoGetOne } from '@/lib/data/repo-helpers';
import { selectBackend } from '@/lib/data/selector';
import { ApiError } from './auth';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function call<T>(path: string, init: RequestInit = {}, csrf = false): Promise<T> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (csrf) {
    const c = readCookie('ga10_csrf');
    if (c) headers['x-csrf-token'] = c;
  }
  const res = await fetch(path, { ...init, credentials: 'include', headers });
  if (res.status === 204) return undefined as T;
  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try { body = JSON.parse(text); } catch { body = text; }
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error');
  }
  return body as T;
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface Contact {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  emails: string[];
  phones: string[];
  organization: string | null;
  gravatarHash: string | null;
  linkedEntityType: string | null;
  linkedEntityId: string | null;
  address: string | null;
  contactTypeCt: string | null;
  officeId: string | null;
  jobCt: string | null;
  notes: string | null;
  latitude: number | null;
  longitude: number | null;
  geocodedAt: string | null;
  geocodingProvider: string | null;
  status: boolean;
  createdAt: string;
  updatedBy: string | null;
  version: number;
  // v2
  tags: string[];
  aiScore: number | null;
  followUpAt: string | null;
  lastContactedAt: string | null;
  mergedIntoId: string | null;
  enrichedJson: unknown;
  consentGiven: boolean;
  consentDate: string | null;
  languagePref: string | null;
  accessibilityNotes: string | null;
}

export interface ContactListResult {
  items: Contact[];
  nextCursor: string | null;
}

export interface CreateContactInput {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  emails?: string[];
  phones?: string[];
  organization?: string;
  linkedEntityType?: string;
  linkedEntityId?: string;
  address?: string;
  contactTypeCt?: string;
  officeId?: string;
  jobCt?: string;
  notes?: string;
  // v2
  tags?: string[];
  languagePref?: string;
  accessibilityNotes?: string;
  consentGiven?: boolean;
  consentDate?: string;
}

export type UpdateContactInput = Partial<CreateContactInput & { status: boolean }>;

export interface CommsLog {
  id: string;
  contactId: string;
  userId: string;
  actionType: string;
  direction: string | null;
  subject: string | null;
  body: string | null;
  createdAt: string;
}

export interface CommsLogListResult {
  items: CommsLog[];
  nextCursor: string | null;
}

export interface CreateCommsLogInput {
  actionType: 'email' | 'sms' | 'whatsapp' | 'call' | 'note' | 'meeting';
  direction?: 'inbound' | 'outbound';
  subject?: string;
  body?: string;
}

export interface ContactRelationship {
  id: string;
  fromId: string;
  toId: string;
  relationshipType: string;
}

export interface CreateRelationshipInput {
  toId: string;
  relationshipType: string;
}

export interface SavedSearch {
  id: string;
  userId: string;
  officeId: string | null;
  name: string;
  filters: Record<string, unknown>;
  createdAt: string;
}

export interface SavedSearchFilters {
  search?: string;
  tags?: string[];
  contactTypeCt?: string;
  status?: boolean;
  overdue?: boolean;
  consentGiven?: boolean;
  officeId?: string;
}

export interface CreateSavedSearchInput {
  name: string;
  filters: SavedSearchFilters;
  officeId?: string;
}

export interface DataQuality {
  total: number;
  noEmail: number;
  noPhone: number;
  noAddress: number;
  noOrganization: number;
  overdue: number;
  noConsent: number;
  avgCompleteness: number;
}

export interface ImportRow {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  organization?: string;
  address?: string;
  contactTypeCt?: string;
  officeId?: string;
  notes?: string;
  tags?: string[];
  languagePref?: string;
}

export interface ImportPreviewResult {
  rows: ImportRow[];
  total: number;
  parseErrors: Array<{ line: number; message: string }>;
}

export interface ImportConfirmResult {
  created: number;
  updated: number;
  skipped: number;
}

export type ExportFormat = 'csv' | 'xlsx' | 'vcf' | 'json' | 'gmail-csv' | 'outlook-csv';

export interface ListContactsOpts {
  cursor?: string;
  limit?: number;
  search?: string;
  officeId?: string;
  // v2 filters
  tags?: string | string[];
  contactTypeCt?: string;
  status?: boolean;
  overdue?: boolean;
  consentGiven?: boolean;
  hasEmail?: boolean;
  hasPhone?: boolean;
}

// ─── URL helpers ──────────────────────────────────────────────────────────────

/** Returns a URL that triggers the browser to download a vCard file. */
export function vcardUrl(contactId: string): string {
  return `/api/address-book/${encodeURIComponent(contactId)}/vcard`;
}

/** Returns a URL that renders the contact's QR code as a PNG. */
export function qrCodeUrl(contactId: string): string {
  return `/api/address-book/${encodeURIComponent(contactId)}/qrcode`;
}

/** Returns a URL that triggers a bulk export download. */
export function exportUrl(format: ExportFormat, opts: Omit<ListContactsOpts, 'cursor' | 'limit'> & { ids?: string[] } = {}): string {
  const p = new URLSearchParams({ format });
  if (opts.officeId) p.set('officeId', opts.officeId);
  if (opts.search) p.set('search', opts.search);
  if (opts.contactTypeCt) p.set('contactTypeCt', opts.contactTypeCt);
  if (opts.tags) p.set('tags', Array.isArray(opts.tags) ? opts.tags.join(',') : opts.tags);
  if (opts.ids) p.set('ids', opts.ids.join(','));
  return `/api/address-book/export?${p.toString()}`;
}

// ─── Contact CRUD ─────────────────────────────────────────────────────────────

// DATA-007: addressBook is a USEFUL read-only-cache entity. Reads route through
// `dataRepository` — online to `/api/address-book`, offline to the addressBook
// syncSnapshot. Boolean/tag filters are applied in-memory offline.
export async function listContacts(opts: ListContactsOpts = {}): Promise<ContactListResult> {
  if (selectBackend() === 'offline') {
    const items = await repoGetMany<Contact>('addressBook', {
      where: {
        ...(opts.officeId ? { officeId: opts.officeId } : {}),
        ...(opts.contactTypeCt ? { contactTypeCt: opts.contactTypeCt } : {}),
        ...(opts.status !== undefined ? { status: opts.status } : {}),
        ...(opts.consentGiven !== undefined ? { consentGiven: opts.consentGiven } : {}),
      },
      search: opts.search,
      limit: opts.limit,
    });
    const tags = opts.tags
      ? Array.isArray(opts.tags)
        ? opts.tags
        : opts.tags.split(',')
      : [];
    const filtered = items.filter(
      (c) =>
        (tags.length === 0 || tags.every((t) => c.tags?.includes(t))) &&
        (opts.hasEmail === undefined ||
          (c.emails?.length > 0 || !!c.email) === opts.hasEmail) &&
        (opts.hasPhone === undefined ||
          (c.phones?.length > 0 || !!c.phone) === opts.hasPhone),
    );
    return { items: filtered, nextCursor: null };
  }
  const p = new URLSearchParams();
  if (opts.cursor) p.set('cursor', opts.cursor);
  if (opts.limit) p.set('limit', String(opts.limit));
  if (opts.search) p.set('search', opts.search);
  if (opts.officeId) p.set('officeId', opts.officeId);
  if (opts.contactTypeCt) p.set('contactTypeCt', opts.contactTypeCt);
  if (opts.tags) p.set('tags', Array.isArray(opts.tags) ? opts.tags.join(',') : opts.tags);
  if (opts.status !== undefined) p.set('status', String(opts.status));
  if (opts.overdue !== undefined) p.set('overdue', String(opts.overdue));
  if (opts.consentGiven !== undefined) p.set('consentGiven', String(opts.consentGiven));
  if (opts.hasEmail !== undefined) p.set('hasEmail', String(opts.hasEmail));
  if (opts.hasPhone !== undefined) p.set('hasPhone', String(opts.hasPhone));
  const qs = p.toString();
  return call(`/api/address-book${qs ? `?${qs}` : ''}`);
}

export async function getContact(id: string): Promise<Contact> {
  if (selectBackend() === 'offline') {
    const row = await repoGetOne<Contact>('addressBook', id);
    if (!row) throw new ApiError(404, 'not_found');
    return row;
  }
  return call(`/api/address-book/${encodeURIComponent(id)}`);
}

export async function createContact(input: CreateContactInput): Promise<Contact> {
  return call('/api/address-book', { method: 'POST', body: JSON.stringify(input) }, true);
}

export async function updateContact(id: string, input: UpdateContactInput): Promise<Contact> {
  return call(`/api/address-book/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(input) }, true);
}

export async function deleteContact(id: string): Promise<void> {
  return call(`/api/address-book/${encodeURIComponent(id)}`, { method: 'DELETE' }, true);
}

export async function hardDeleteContact(id: string): Promise<void> {
  return call(`/api/address-book/${encodeURIComponent(id)}/hard-delete`, { method: 'DELETE' }, true);
}

// ─── Tags ─────────────────────────────────────────────────────────────────────

export async function listTags(officeId?: string): Promise<string[]> {
  const p = new URLSearchParams();
  if (officeId) p.set('officeId', officeId);
  const qs = p.toString();
  return call(`/api/address-book/tags${qs ? `?${qs}` : ''}`);
}

// ─── Duplicates & Merge ───────────────────────────────────────────────────────

export async function detectDuplicates(contactId: string, officeId?: string): Promise<Contact[]> {
  const p = new URLSearchParams();
  if (officeId) p.set('officeId', officeId);
  const qs = p.toString();
  return call(`/api/address-book/${encodeURIComponent(contactId)}/duplicates${qs ? `?${qs}` : ''}`);
}

export async function mergeContacts(targetId: string, sourceId: string): Promise<void> {
  return call('/api/address-book/merge', { method: 'POST', body: JSON.stringify({ targetId, sourceId }) }, true);
}

// ─── Enrich ───────────────────────────────────────────────────────────────────

export async function enrichContact(
  contactId: string,
  provider: 'hunter' | 'clearbit' | 'pdl' = 'hunter',
): Promise<Contact> {
  return call(
    `/api/address-book/${encodeURIComponent(contactId)}/enrich`,
    { method: 'POST', body: JSON.stringify({ provider }) },
    true,
  );
}

// ─── Data Quality ─────────────────────────────────────────────────────────────

export async function getDataQuality(officeId?: string): Promise<DataQuality> {
  const p = new URLSearchParams();
  if (officeId) p.set('officeId', officeId);
  const qs = p.toString();
  return call(`/api/address-book/quality${qs ? `?${qs}` : ''}`);
}

// ─── Saved Searches ───────────────────────────────────────────────────────────

export async function listSavedSearches(officeId?: string): Promise<SavedSearch[]> {
  const p = new URLSearchParams();
  if (officeId) p.set('officeId', officeId);
  const qs = p.toString();
  return call(`/api/address-book/saved-searches${qs ? `?${qs}` : ''}`);
}

export async function createSavedSearch(input: CreateSavedSearchInput): Promise<SavedSearch> {
  return call('/api/address-book/saved-searches', { method: 'POST', body: JSON.stringify(input) }, true);
}

export async function deleteSavedSearch(id: string): Promise<void> {
  return call(`/api/address-book/saved-searches/${encodeURIComponent(id)}`, { method: 'DELETE' }, true);
}

// ─── Import ───────────────────────────────────────────────────────────────────

/** Upload a file for preview (returns parsed rows before confirm). */
export async function previewImport(
  file: File,
  opts: { format?: string; officeId?: string; encoding?: string } = {},
): Promise<ImportPreviewResult> {
  const form = new FormData();
  form.append('file', file);
  if (opts.format) form.append('format', opts.format);
  if (opts.officeId) form.append('officeId', opts.officeId);
  if (opts.encoding) form.append('encoding', opts.encoding);
  const csrf = readCookie('ga10_csrf');
  const headers: Record<string, string> = {};
  if (csrf) headers['x-csrf-token'] = csrf;
  const res = await fetch('/api/address-book/import/preview', {
    method: 'POST',
    body: form,
    credentials: 'include',
    headers,
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))).error;
    throw new ApiError(res.status, err?.code ?? 'import_preview_failed');
  }
  return res.json();
}

/** Confirm an import with the (possibly edited) rows. */
export async function confirmImport(
  rows: ImportRow[],
  opts: { strategy?: 'skip' | 'overwrite' | 'merge'; officeId?: string } = {},
): Promise<ImportConfirmResult> {
  return call(
    '/api/address-book/import/confirm',
    { method: 'POST', body: JSON.stringify({ rows, strategy: opts.strategy ?? 'skip', officeId: opts.officeId }) },
    true,
  );
}

/** Returns the URL to download a CSV template for the given format. */
export function importTemplateUrl(format: 'csv' | 'xlsx' = 'csv'): string {
  return `/api/address-book/import/template?format=${format}`;
}

// ─── Comms Log ───────────────────────────────────────────────────────────────

export async function listCommsLog(
  contactId: string,
  opts: { cursor?: string; limit?: number } = {},
): Promise<CommsLogListResult> {
  const p = new URLSearchParams();
  if (opts.cursor) p.set('cursor', opts.cursor);
  if (opts.limit) p.set('limit', String(opts.limit));
  const qs = p.toString();
  return call(`/api/address-book/${encodeURIComponent(contactId)}/comms${qs ? `?${qs}` : ''}`);
}

export async function addCommsLog(contactId: string, input: CreateCommsLogInput): Promise<CommsLog> {
  return call(
    `/api/address-book/${encodeURIComponent(contactId)}/comms`,
    { method: 'POST', body: JSON.stringify(input) },
    true,
  );
}

// ─── Send Email / SMS ─────────────────────────────────────────────────────────

export async function sendEmail(
  contactId: string,
  input: { to: string; subject: string; body: string; replyTo?: string },
): Promise<void> {
  return call(
    `/api/address-book/${encodeURIComponent(contactId)}/send-email`,
    { method: 'POST', body: JSON.stringify(input) },
    true,
  );
}

export async function sendSms(contactId: string, input: { to: string; body: string }): Promise<void> {
  return call(
    `/api/address-book/${encodeURIComponent(contactId)}/send-sms`,
    { method: 'POST', body: JSON.stringify(input) },
    true,
  );
}

// ─── Relationships ────────────────────────────────────────────────────────────

export async function listRelationships(contactId: string): Promise<ContactRelationship[]> {
  return call(`/api/address-book/${encodeURIComponent(contactId)}/relationships`);
}

export async function addRelationship(
  contactId: string,
  input: CreateRelationshipInput,
): Promise<ContactRelationship> {
  return call(
    `/api/address-book/${encodeURIComponent(contactId)}/relationships`,
    { method: 'POST', body: JSON.stringify(input) },
    true,
  );
}

export async function removeRelationship(contactId: string, relationshipId: string): Promise<void> {
  return call(
    `/api/address-book/${encodeURIComponent(contactId)}/relationships/${encodeURIComponent(relationshipId)}`,
    { method: 'DELETE' },
    true,
  );
}
