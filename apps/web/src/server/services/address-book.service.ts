import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope, narrowOfficeScope } from '../auth/office-scope';
import type {
  AddressBookCreateInput,
  AddressBookUpdateInput,
  AddressBookQuery,
  CommsLogCreateInput,
  RelationshipCreateInput,
  SavedSearchCreateInput,
  MergeContactsInput,
  ImportConfirmInput,
  ExportFormat,
} from '../http/schemas/address-book';
import {
  findAllContacts,
  findContactById,
  createContact,
  updateContact,
  softDeleteContact,
  hardDeleteContact,
  bulkUpsertContacts,
  mergeContacts,
  findManyForExport,
  findUniqueTags,
  findPotentialDuplicates,
  countContactsByQuality,
  listSavedSearches,
  createSavedSearch,
  deleteSavedSearch,
  listCommsLog,
  createCommsLog,
  listRelationships,
  createRelationship,
  deleteRelationship,
  type CommsLogRow,
  type GeocodePatch,
  type RelationshipRow,
  type AddressBookRow,
  type BulkUpsertRow,
} from '../repositories/address-book.repository';
import { geocode } from './geocoding.service';

// ─── DTOs ────────────────────────────────────────────────────────────────────

export interface ContactDto {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  emails: unknown;
  phones: unknown;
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
  // v2 fields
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

export interface CommsLogDto {
  id: string;
  contactId: string;
  userId: string;
  actionType: string;
  direction: string | null;
  subject: string | null;
  body: string | null;
  createdAt: string;
}

export interface RelationshipDto {
  id: string;
  fromId: string;
  toId: string;
  relationshipType: string;
}

export interface SavedSearchDto {
  id: string;
  userId: string;
  officeId: string | null;
  name: string;
  filters: unknown;
  createdAt: string;
}

export interface DataQualityDto {
  total: number;
  noEmail: number;
  noPhone: number;
  noAddress: number;
  noOrganization: number;
  overdue: number;
  noConsent: number;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function requireRead(roles: string[]): Promise<void> {
  if (!(await enforce(roles, 'address-book:*', 'read'))) throw new ForbiddenError('address_book_read_denied');
}

async function requireWrite(roles: string[]): Promise<void> {
  if (!(await enforce(roles, 'address-book:*', 'write'))) throw new ForbiddenError('address_book_write_denied');
}

/**
 * Load a contact constrained to the caller's office scope (multitenancy).
 * A scoped caller resolving a contact outside its offices gets a 404 —
 * cross-tenant IDOR is indistinguishable from "not found".
 */
async function loadScopedContact(ctx: RequestContext, id: string): Promise<AddressBookRow> {
  const officeIds = await resolveOfficeScope(ctx, 'address-book:*');
  const row = await findContactById(ctx.prisma, id, { officeIds });
  if (!row) throw new NotFoundError('contact_not_found');
  return row;
}

function toContactDto(r: AddressBookRow | null): ContactDto {
  if (!r) throw new NotFoundError('contact_not_found');
  return {
    id: r.id,
    firstName: r.firstName,
    lastName: r.lastName,
    email: r.email,
    phone: r.phone,
    emails: r.emails,
    phones: r.phones,
    organization: r.organization,
    gravatarHash: r.gravatarHash,
    linkedEntityType: r.linkedEntityType,
    linkedEntityId: r.linkedEntityId,
    address: r.address,
    contactTypeCt: r.contactTypeCt,
    officeId: r.officeId,
    jobCt: r.jobCt,
    notes: r.notes,
    latitude: r.latitude,
    longitude: r.longitude,
    geocodedAt: r.geocodedAt ? r.geocodedAt.toISOString() : null,
    geocodingProvider: r.geocodingProvider,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    updatedBy: r.updatedBy,
    version: r.version,
    tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
    aiScore: r.aiScore,
    followUpAt: r.followUpAt ? r.followUpAt.toISOString() : null,
    lastContactedAt: r.lastContactedAt ? r.lastContactedAt.toISOString() : null,
    mergedIntoId: r.mergedIntoId,
    enrichedJson: r.enrichedJson,
    consentGiven: r.consentGiven,
    consentDate: r.consentDate ? r.consentDate.toISOString() : null,
    languagePref: r.languagePref,
    accessibilityNotes: r.accessibilityNotes,
  };
}

async function resolveGeocode(
  ctx: RequestContext,
  address: string | undefined | null,
): Promise<GeocodePatch | null | undefined> {
  if (address === null || address === undefined) return undefined;
  const clean = address.trim();
  if (clean.length === 0) {
    return { latitude: null, longitude: null, geocodedAt: null, geocodingProvider: null };
  }
  const r = await geocode({ redis: ctx.redis, logger: ctx.logger }, clean);
  if (!r) return undefined;
  return {
    latitude: r.latitude,
    longitude: r.longitude,
    geocodedAt: new Date(),
    geocodingProvider: r.provider,
  };
}

function toCommsDto(r: CommsLogRow): CommsLogDto {
  return {
    id: r.id,
    contactId: r.contactId,
    userId: r.userId,
    actionType: r.actionType,
    direction: r.direction,
    subject: r.subject,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
  };
}

function toRelationshipDto(r: RelationshipRow): RelationshipDto {
  return { id: r.id, fromId: r.fromId, toId: r.toId, relationshipType: r.relationshipType };
}

// ─── Contact CRUD ─────────────────────────────────────────────────────────────

export async function listContacts(
  ctx: RequestContext,
  roles: string[],
  query: AddressBookQuery,
): Promise<{ items: ContactDto[]; nextCursor: string | null }> {
  await requireRead(roles);
  // Multitenancy: scope the listing to the caller's offices; a client-supplied
  // `officeId` is honoured only when within scope (never trusted to widen).
  const scope = await resolveOfficeScope(ctx, 'address-book:*');
  const officeIds = narrowOfficeScope(scope, query.officeId);
  const { items, nextCursor } = await findAllContacts(ctx.prisma, {
    ...query,
    officeId: undefined,
    officeIds,
  });
  return { items: items.map(toContactDto), nextCursor };
}

export async function getContact(
  ctx: RequestContext,
  roles: string[],
  id: string,
): Promise<ContactDto> {
  await requireRead(roles);
  return toContactDto(await loadScopedContact(ctx, id));
}

export async function createContactService(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: AddressBookCreateInput,
): Promise<ContactDto> {
  await requireWrite(roles);
  const geocodePatch = await resolveGeocode(ctx, input.address);
  const row = await createContact(ctx.prisma, {
    ...input,
    createdBy: userId,
    geocode: geocodePatch ?? undefined,
  });
  return toContactDto(row);
}

export async function updateContactService(
  ctx: RequestContext,
  roles: string[],
  id: string,
  userId: string,
  input: AddressBookUpdateInput,
): Promise<ContactDto> {
  await requireWrite(roles);
  const officeIds = await resolveOfficeScope(ctx, 'address-book:*');
  const existing = await findContactById(ctx.prisma, id, { officeIds });
  if (!existing) throw new NotFoundError('contact_not_found');
  // Re-assigning a contact to another office is cross-tenant; a scoped caller
  // may not move it outside its own scope.
  if (input.officeId && officeIds && !officeIds.includes(input.officeId)) {
    throw new ForbiddenError('address_book_office_reassign_denied');
  }
  const addressChanged = input.address !== undefined && input.address !== existing.address;
  const geocodePatch = addressChanged ? await resolveGeocode(ctx, input.address) : undefined;
  const row = await updateContact(ctx.prisma, id, {
    ...input,
    updatedBy: userId,
    ...(geocodePatch !== undefined ? { geocode: geocodePatch } : {}),
  });
  return toContactDto(row);
}

export async function deleteContactService(
  ctx: RequestContext,
  roles: string[],
  id: string,
): Promise<void> {
  await requireWrite(roles);
  await loadScopedContact(ctx, id);
  await softDeleteContact(ctx.prisma, id);
}

export async function hardDeleteContactService(
  ctx: RequestContext,
  roles: string[],
  id: string,
): Promise<void> {
  await requireWrite(roles);
  await loadScopedContact(ctx, id);
  await hardDeleteContact(ctx.prisma, id);
  ctx.logger.info({ contactId: id }, 'address_book: hard_delete (GDPR)');
}

// ─── Export ───────────────────────────────────────────────────────────────────

export async function exportContactsService(
  ctx: RequestContext,
  roles: string[],
  format: ExportFormat,
  filters: Omit<AddressBookQuery, 'cursor' | 'limit'>,
): Promise<AddressBookRow[]> {
  await requireRead(roles);
  const scope = await resolveOfficeScope(ctx, 'address-book:*');
  const officeIds = narrowOfficeScope(scope, filters.officeId);
  return findManyForExport(ctx.prisma, { ...filters, officeId: undefined, officeIds });
}

// ─── Import ───────────────────────────────────────────────────────────────────

export async function importContactsService(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: ImportConfirmInput,
): Promise<{ created: number; updated: number; skipped: number }> {
  await requireWrite(roles);
  const rows: BulkUpsertRow[] = input.rows.map((r) => ({
    ...r,
    officeId: r.officeId ?? input.officeId,
    createdBy: userId,
  }));
  return bulkUpsertContacts(ctx.prisma, rows, input.strategy);
}

// ─── Tags ─────────────────────────────────────────────────────────────────────

export async function listTagsService(
  ctx: RequestContext,
  roles: string[],
  officeId?: string,
): Promise<string[]> {
  await requireRead(roles);
  return findUniqueTags(ctx.prisma, officeId);
}

// ─── Merge & Duplicates ───────────────────────────────────────────────────────

export async function detectDuplicatesService(
  ctx: RequestContext,
  roles: string[],
  contactId: string,
  officeId?: string,
): Promise<ContactDto[]> {
  await requireRead(roles);
  const scope = await resolveOfficeScope(ctx, 'address-book:*');
  const officeIds = narrowOfficeScope(scope, officeId);
  const rows = await findPotentialDuplicates(ctx.prisma, contactId, officeIds);
  return rows.map(toContactDto);
}

export async function mergeContactsService(
  ctx: RequestContext,
  roles: string[],
  input: MergeContactsInput,
): Promise<void> {
  await requireWrite(roles);
  // Multitenancy: both contacts must resolve inside the caller's scope —
  // otherwise a scoped user could merge (and thereby read/destroy) a contact
  // belonging to another tenant.
  const officeIds = await resolveOfficeScope(ctx, 'address-book:*');
  const [target, source] = await Promise.all([
    findContactById(ctx.prisma, input.targetId, { officeIds }),
    findContactById(ctx.prisma, input.sourceId, { officeIds }),
  ]);
  if (!target || !source) throw new NotFoundError('contact_not_found');
  await mergeContacts(ctx.prisma, input.targetId, input.sourceId);
}

// ─── Saved Searches ───────────────────────────────────────────────────────────

export async function listSavedSearchesService(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  officeId?: string,
): Promise<SavedSearchDto[]> {
  await requireRead(roles);
  const rows = await listSavedSearches(ctx.prisma, userId, officeId);
  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    officeId: r.officeId,
    name: r.name,
    filters: r.filters,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function createSavedSearchService(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: SavedSearchCreateInput,
): Promise<SavedSearchDto> {
  await requireRead(roles);
  const row = await createSavedSearch(ctx.prisma, { ...input, userId });
  return {
    id: row.id,
    userId: row.userId,
    officeId: row.officeId,
    name: row.name,
    filters: row.filters,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function deleteSavedSearchService(
  ctx: RequestContext,
  roles: string[],
  id: string,
  userId: string,
): Promise<void> {
  await requireRead(roles);
  await deleteSavedSearch(ctx.prisma, id, userId);
}

// ─── Data Quality ─────────────────────────────────────────────────────────────

export async function getDataQualityService(
  ctx: RequestContext,
  roles: string[],
  officeId?: string,
): Promise<DataQualityDto> {
  await requireRead(roles);
  return countContactsByQuality(ctx.prisma, officeId);
}

// ─── Comms Log ───────────────────────────────────────────────────────────────

export async function listContactComms(
  ctx: RequestContext,
  roles: string[],
  contactId: string,
  opts: { cursor?: string; limit?: number },
): Promise<{ items: CommsLogDto[]; nextCursor: string | null }> {
  await requireRead(roles);
  await loadScopedContact(ctx, contactId);
  const { items, nextCursor } = await listCommsLog(ctx.prisma, contactId, opts);
  return { items: items.map(toCommsDto), nextCursor };
}

export async function addCommsLog(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  contactId: string,
  input: CommsLogCreateInput,
): Promise<CommsLogDto> {
  await requireWrite(roles);
  await loadScopedContact(ctx, contactId);
  const row = await createCommsLog(ctx.prisma, { ...input, contactId, userId });
  return toCommsDto(row);
}

// ─── Relationships ────────────────────────────────────────────────────────────

export async function listContactRelationships(
  ctx: RequestContext,
  roles: string[],
  contactId: string,
): Promise<RelationshipDto[]> {
  await requireRead(roles);
  await loadScopedContact(ctx, contactId);
  const rows = await listRelationships(ctx.prisma, contactId);
  return rows.map(toRelationshipDto);
}

export async function addRelationship(
  ctx: RequestContext,
  roles: string[],
  fromId: string,
  input: RelationshipCreateInput,
): Promise<RelationshipDto> {
  await requireWrite(roles);
  const officeIds = await resolveOfficeScope(ctx, 'address-book:*');
  const [from, to] = await Promise.all([
    findContactById(ctx.prisma, fromId, { officeIds }),
    findContactById(ctx.prisma, input.toId, { officeIds }),
  ]);
  if (!from || !to) throw new NotFoundError('contact_not_found');
  const row = await createRelationship(ctx.prisma, fromId, input.toId, input.relationshipType);
  return toRelationshipDto(row);
}

export async function removeRelationship(
  ctx: RequestContext,
  roles: string[],
  id: string,
): Promise<void> {
  await requireWrite(roles);
  await deleteRelationship(ctx.prisma, id);
}
