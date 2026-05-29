import type { PrismaClient } from '@prisma/client';
import { Prisma } from '@prisma/client';
import crypto from 'node:crypto';

// ─── Types ───────────────────────────────────────────────────────────────────

const DEFAULT_SELECT = {
  id: true,
  createdAt: true,
  status: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  emails: true,
  phones: true,
  organization: true,
  gravatarHash: true,
  linkedEntityType: true,
  linkedEntityId: true,
  address: true,
  contactTypeCt: true,
  officeId: true,
  jobCt: true,
  notes: true,
  latitude: true,
  longitude: true,
  geocodedAt: true,
  geocodingProvider: true,
  softDelete: true,
  createdBy: true,
  updatedBy: true,
  version: true,
  // v2 fields
  tags: true,
  aiScore: true,
  followUpAt: true,
  lastContactedAt: true,
  mergedIntoId: true,
  enrichedJson: true,
  consentGiven: true,
  consentDate: true,
  languagePref: true,
  accessibilityNotes: true,
} as const;

export type AddressBookRow = {
  id: string;
  createdAt: Date;
  status: boolean;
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
  geocodedAt: Date | null;
  geocodingProvider: string | null;
  softDelete: boolean;
  createdBy: string;
  updatedBy: string | null;
  version: number;
  tags: unknown;
  aiScore: number | null;
  followUpAt: Date | null;
  lastContactedAt: Date | null;
  mergedIntoId: string | null;
  enrichedJson: unknown;
  consentGiven: boolean;
  consentDate: Date | null;
  languagePref: string | null;
  accessibilityNotes: string | null;
};

export interface ContactFilters {
  cursor?: string;
  limit?: number;
  search?: string;
  /** Single client-requested office. Untrusted — validate against scope. */
  officeId?: string;
  /** Office-scope allowlist injected by the service layer (multitenancy). */
  officeIds?: string[];
  tags?: string[];
  contactTypeCt?: string;
  status?: boolean;
  overdue?: boolean;       // followUpAt < now
  consentGiven?: boolean;
  hasEmail?: boolean;
  hasPhone?: boolean;
  hasMissingFields?: boolean; // completeness < 100%
}

function computeGravatarHash(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

// ─── List / Search ────────────────────────────────────────────────────────────

export async function findAllContacts(
  prisma: PrismaClient,
  opts: ContactFilters,
): Promise<{ items: AddressBookRow[]; nextCursor: string | null }> {
  const limit = Math.min(opts.limit ?? 50, 100);
  const now = new Date();

  const where: Record<string, unknown> = {
    softDelete: false,
    mergedIntoId: null,
  };
  // Office-scope allowlist wins over the (untrusted) single `officeId`.
  if (opts.officeIds) where.officeId = { in: opts.officeIds };
  else if (opts.officeId) where.officeId = opts.officeId;
  if (opts.contactTypeCt) where.contactTypeCt = opts.contactTypeCt;
  if (typeof opts.status === 'boolean') where.status = opts.status;
  if (typeof opts.consentGiven === 'boolean') where.consentGiven = opts.consentGiven;
  if (opts.overdue) where.followUpAt = { lte: now };
  if (opts.hasEmail) where.email = { not: null };
  if (opts.hasPhone) where.phone = { not: null };
  if (opts.search) {
    where.OR = [
      { firstName: { contains: opts.search, mode: 'insensitive' } },
      { lastName: { contains: opts.search, mode: 'insensitive' } },
      { email: { contains: opts.search, mode: 'insensitive' } },
      { organization: { contains: opts.search, mode: 'insensitive' } },
    ];
  }

  // Tag filtering via raw SQL since Prisma doesn't support array_to_jsonb operations
  // We fetch and filter post-query for simple cases; for large datasets use $queryRaw
  const items = await prisma.address_book.findMany({
    where: where as Prisma.address_bookWhereInput,
    select: DEFAULT_SELECT,
    orderBy: [{ aiScore: 'desc' }, { createdAt: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });

  // Client-side tag filter (JSON array contains check)
  const filtered = opts.tags && opts.tags.length > 0
    ? items.filter((item) => {
        const itemTags = Array.isArray(item.tags) ? (item.tags as string[]) : [];
        return opts.tags!.every((t) => itemTags.includes(t));
      })
    : items;

  const hasMore = filtered.length > limit;
  const page = hasMore ? filtered.slice(0, limit) : filtered;
  return {
    items: page as AddressBookRow[],
    nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
  };
}

export async function findContactById(
  prisma: PrismaClient,
  id: string,
  opts: { officeIds?: string[] } = {},
): Promise<AddressBookRow | null> {
  return prisma.address_book.findFirst({
    where: {
      id,
      softDelete: false,
      // Multitenancy: a scoped caller may only resolve a contact inside its
      // office allowlist. `undefined` (admin) skips the filter entirely.
      ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
    },
    select: DEFAULT_SELECT,
  }) as Promise<AddressBookRow | null>;
}

// ─── Export (no pagination, returns all matching rows) ─────────────────────

export async function findManyForExport(
  prisma: PrismaClient,
  opts: Omit<ContactFilters, 'cursor' | 'limit'>,
): Promise<AddressBookRow[]> {
  const now = new Date();
  const where: Record<string, unknown> = {
    softDelete: false,
    mergedIntoId: null,
  };
  // Office-scope allowlist wins over the (untrusted) single `officeId`.
  if (opts.officeIds) where.officeId = { in: opts.officeIds };
  else if (opts.officeId) where.officeId = opts.officeId;
  if (opts.contactTypeCt) where.contactTypeCt = opts.contactTypeCt;
  if (typeof opts.status === 'boolean') where.status = opts.status;
  if (typeof opts.consentGiven === 'boolean') where.consentGiven = opts.consentGiven;
  if (opts.overdue) where.followUpAt = { lte: now };
  if (opts.search) {
    where.OR = [
      { firstName: { contains: opts.search, mode: 'insensitive' } },
      { lastName: { contains: opts.search, mode: 'insensitive' } },
      { email: { contains: opts.search, mode: 'insensitive' } },
      { organization: { contains: opts.search, mode: 'insensitive' } },
    ];
  }

  const items = await prisma.address_book.findMany({
    where: where as Prisma.address_bookWhereInput,
    select: DEFAULT_SELECT,
    orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
  });

  return (opts.tags && opts.tags.length > 0
    ? items.filter((item) => {
        const itemTags = Array.isArray(item.tags) ? (item.tags as string[]) : [];
        return opts.tags!.every((t) => itemTags.includes(t));
      })
    : items) as AddressBookRow[];
}

// ─── Tags ─────────────────────────────────────────────────────────────────────

/** Returns unique tags across all active contacts for a given office. */
export async function findUniqueTags(
  prisma: PrismaClient,
  officeId?: string,
): Promise<string[]> {
  // Use raw SQL to unnest JSON array tags
  const result = await prisma.$queryRawUnsafe<{ tag: string }[]>(
    `SELECT DISTINCT jsonb_array_elements_text(tags) AS tag
     FROM address_book
     WHERE soft_delete = false
     ${officeId ? `AND office_id = $1` : ''}
     ORDER BY tag`,
    ...(officeId ? [officeId] : []),
  );
  return result.map((r) => r.tag).filter(Boolean);
}

// ─── Create / Update ──────────────────────────────────────────────────────────

export interface GeocodePatch {
  latitude: number | null;
  longitude: number | null;
  geocodedAt: Date | null;
  geocodingProvider: string | null;
}

export interface ContactCreateData {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  emails?: unknown;
  phones?: unknown;
  organization?: string;
  linkedEntityType?: string;
  linkedEntityId?: string;
  address?: string;
  contactTypeCt?: string;
  officeId?: string;
  jobCt?: string;
  notes?: string;
  tags?: string[];
  languagePref?: string;
  accessibilityNotes?: string;
  consentGiven?: boolean;
  consentDate?: Date;
  createdBy: string;
  geocode?: GeocodePatch;
}

export async function createContact(
  prisma: PrismaClient,
  data: ContactCreateData,
): Promise<AddressBookRow> {
  const primaryEmail = data.email ?? (Array.isArray(data.emails) && data.emails.length > 0 ? (data.emails[0] as string) : undefined);
  const gravatarHash = primaryEmail ? computeGravatarHash(primaryEmail) : undefined;

  return prisma.address_book.create({
    data: {
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
      phone: data.phone,
      emails: data.emails ?? [],
      phones: data.phones ?? [],
      organization: data.organization,
      gravatarHash,
      linkedEntityType: data.linkedEntityType,
      linkedEntityId: data.linkedEntityId,
      address: data.address,
      contactTypeCt: data.contactTypeCt,
      officeId: data.officeId,
      jobCt: data.jobCt,
      notes: data.notes,
      tags: data.tags ?? [],
      languagePref: data.languagePref,
      accessibilityNotes: data.accessibilityNotes,
      consentGiven: data.consentGiven ?? false,
      consentDate: data.consentDate,
      createdBy: data.createdBy,
      updatedAt: Date.now() / 1000,
      ...(data.geocode ? {
        latitude: data.geocode.latitude,
        longitude: data.geocode.longitude,
        geocodedAt: data.geocode.geocodedAt,
        geocodingProvider: data.geocode.geocodingProvider,
      } : {}),
    },
    select: DEFAULT_SELECT,
  }) as Promise<AddressBookRow>;
}

export interface ContactUpdateData {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  emails?: unknown;
  phones?: unknown;
  organization?: string;
  linkedEntityType?: string;
  linkedEntityId?: string;
  address?: string;
  contactTypeCt?: string;
  officeId?: string;
  jobCt?: string;
  notes?: string;
  status?: boolean;
  tags?: string[];
  languagePref?: string;
  accessibilityNotes?: string;
  consentGiven?: boolean;
  consentDate?: Date | null;
  aiScore?: number | null;
  followUpAt?: Date | null;
  lastContactedAt?: Date | null;
  enrichedJson?: unknown;
  updatedBy?: string;
  geocode?: GeocodePatch | null;
}

export async function updateContact(
  prisma: PrismaClient,
  id: string,
  data: ContactUpdateData,
): Promise<AddressBookRow> {
  const { geocode, ...rest } = data;
  const updateData: Record<string, unknown> = { ...rest, updatedAt: Date.now() / 1000 };
  const primaryEmail = data.email ?? (Array.isArray(data.emails) && data.emails.length > 0 ? (data.emails[0] as string) : undefined);
  if (primaryEmail) {
    updateData.gravatarHash = computeGravatarHash(primaryEmail);
  }
  if (geocode !== undefined) {
    updateData.latitude = geocode?.latitude ?? null;
    updateData.longitude = geocode?.longitude ?? null;
    updateData.geocodedAt = geocode?.geocodedAt ?? null;
    updateData.geocodingProvider = geocode?.geocodingProvider ?? null;
  }
  return prisma.address_book.update({
    where: { id },
    data: updateData,
    select: DEFAULT_SELECT,
  }) as Promise<AddressBookRow>;
}

export async function softDeleteContact(prisma: PrismaClient, id: string): Promise<void> {
  await prisma.address_book.update({
    where: { id },
    data: { softDelete: true, updatedAt: Date.now() / 1000 },
  });
}

/** Hard-delete a contact and all related rows (GDPR right to erasure). */
export async function hardDeleteContact(prisma: PrismaClient, id: string): Promise<void> {
  await prisma.$transaction([
    prisma.comms_log.deleteMany({ where: { contactId: id } }),
    prisma.address_book_relationship.deleteMany({
      where: { OR: [{ fromId: id }, { toId: id }] },
    }),
    prisma.address_book.delete({ where: { id } }),
  ]);
}

// ─── Bulk upsert (import) ─────────────────────────────────────────────────────

export interface BulkUpsertRow {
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
  createdBy: string;
}

export type BulkUpsertResult = {
  created: number;
  updated: number;
  skipped: number;
};

export async function bulkUpsertContacts(
  prisma: PrismaClient,
  rows: BulkUpsertRow[],
  strategy: 'skip' | 'overwrite' | 'merge',
): Promise<BulkUpsertResult> {
  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const row of rows) {
    const existing = row.email
      ? await prisma.address_book.findFirst({
          where: { email: row.email, softDelete: false },
          select: { id: true },
        })
      : null;

    if (existing) {
      if (strategy === 'skip') {
        skipped++;
        continue;
      }
      const updateData = strategy === 'overwrite'
        ? row
        : {
            firstName: row.firstName || undefined,
            lastName: row.lastName || undefined,
            phone: row.phone || undefined,
            organization: row.organization || undefined,
            address: row.address || undefined,
            notes: row.notes || undefined,
          };
      await prisma.address_book.update({
        where: { id: existing.id },
        data: { ...updateData, updatedAt: Date.now() / 1000 },
      });
      updated++;
    } else {
      const gravatarHash = row.email ? computeGravatarHash(row.email) : undefined;
      await prisma.address_book.create({
        data: {
          ...row,
          gravatarHash,
          emails: row.email ? [{ value: row.email, label: 'work', primary: true }] : [],
          phones: row.phone ? [{ value: row.phone, label: 'work', primary: true }] : [],
          tags: row.tags ?? [],
          updatedAt: Date.now() / 1000,
        },
      });
      created++;
    }
  }

  return { created, updated, skipped };
}

// ─── Merge ────────────────────────────────────────────────────────────────────

/** Merge `sourceId` into `targetId`. Reassigns comms + relationships, then soft-deletes source. */
export async function mergeContacts(
  prisma: PrismaClient,
  targetId: string,
  sourceId: string,
): Promise<void> {
  await prisma.$transaction([
    // Reassign comms log
    prisma.comms_log.updateMany({
      where: { contactId: sourceId },
      data: { contactId: targetId },
    }),
    // Reassign relationships (avoid unique constraint violations)
    prisma.address_book_relationship.updateMany({
      where: { fromId: sourceId },
      data: { fromId: targetId },
    }),
    prisma.address_book_relationship.updateMany({
      where: { toId: sourceId },
      data: { toId: targetId },
    }),
    // Mark source as merged
    prisma.address_book.update({
      where: { id: sourceId },
      data: { softDelete: true, mergedIntoId: targetId, updatedAt: Date.now() / 1000 },
    }),
  ]);
}

// ─── Saved Searches ──────────────────────────────────────────────────────────

export type SavedSearchRow = {
  id: string;
  userId: string;
  officeId: string | null;
  name: string;
  filters: unknown;
  createdAt: Date;
};

const SAVED_SEARCH_SELECT = { id: true, userId: true, officeId: true, name: true, filters: true, createdAt: true } as const;

export async function listSavedSearches(
  prisma: PrismaClient,
  userId: string,
  officeId?: string,
): Promise<SavedSearchRow[]> {
  return prisma.address_book_saved_search.findMany({
    where: { userId, ...(officeId ? { officeId } : {}) },
    select: SAVED_SEARCH_SELECT,
    orderBy: { createdAt: 'desc' },
  }) as Promise<SavedSearchRow[]>;
}

export async function createSavedSearch(
  prisma: PrismaClient,
  data: { userId: string; officeId?: string; name: string; filters: unknown },
): Promise<SavedSearchRow> {
  return prisma.address_book_saved_search.create({
    data: { userId: data.userId, officeId: data.officeId, name: data.name, filters: data.filters as object },
    select: SAVED_SEARCH_SELECT,
  }) as Promise<SavedSearchRow>;
}

export async function deleteSavedSearch(
  prisma: PrismaClient,
  id: string,
  userId: string,
): Promise<void> {
  await prisma.address_book_saved_search.deleteMany({ where: { id, userId } });
}

// ─── Comms Log ───────────────────────────────────────────────────────────────

export type CommsLogRow = {
  id: string;
  contactId: string;
  userId: string;
  actionType: string;
  direction: string | null;
  subject: string | null;
  body: string | null;
  createdAt: Date;
};

const COMMS_SELECT = {
  id: true,
  contactId: true,
  userId: true,
  actionType: true,
  direction: true,
  subject: true,
  body: true,
  createdAt: true,
} as const;

export async function listCommsLog(
  prisma: PrismaClient,
  contactId: string,
  opts: { cursor?: string; limit?: number } = {},
): Promise<{ items: CommsLogRow[]; nextCursor: string | null }> {
  const limit = Math.min(opts.limit ?? 50, 100);
  const items = await prisma.comms_log.findMany({
    where: { contactId },
    select: COMMS_SELECT,
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, limit) : items;
  return {
    items: page as CommsLogRow[],
    nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
  };
}

export async function createCommsLog(
  prisma: PrismaClient,
  data: {
    contactId: string;
    userId: string;
    actionType: string;
    direction?: string;
    subject?: string;
    body?: string;
  },
): Promise<CommsLogRow> {
  // Update lastContactedAt on the contact
  await prisma.address_book.update({
    where: { id: data.contactId },
    data: { lastContactedAt: new Date(), updatedAt: Date.now() / 1000 },
  });

  return prisma.comms_log.create({
    data: {
      contactId: data.contactId,
      userId: data.userId,
      actionType: data.actionType,
      direction: data.direction,
      subject: data.subject,
      body: data.body,
    },
    select: COMMS_SELECT,
  }) as Promise<CommsLogRow>;
}

// ─── Relationships ────────────────────────────────────────────────────────────

export type RelationshipRow = {
  id: string;
  fromId: string;
  toId: string;
  relationshipType: string;
};

const REL_SELECT = { id: true, fromId: true, toId: true, relationshipType: true } as const;

export async function listRelationships(
  prisma: PrismaClient,
  contactId: string,
): Promise<RelationshipRow[]> {
  return prisma.address_book_relationship.findMany({
    where: { OR: [{ fromId: contactId }, { toId: contactId }] },
    select: REL_SELECT,
    orderBy: { id: 'asc' },
  }) as Promise<RelationshipRow[]>;
}

export async function createRelationship(
  prisma: PrismaClient,
  fromId: string,
  toId: string,
  relationshipType: string,
): Promise<RelationshipRow> {
  return prisma.address_book_relationship.create({
    data: { fromId, toId, relationshipType },
    select: REL_SELECT,
  }) as Promise<RelationshipRow>;
}

export async function deleteRelationship(
  prisma: PrismaClient,
  id: string,
): Promise<void> {
  await prisma.address_book_relationship.deleteMany({ where: { id } });
}

// ─── Data quality helpers ─────────────────────────────────────────────────────

export async function countContactsByQuality(
  prisma: PrismaClient,
  officeId?: string,
): Promise<{
  total: number;
  noEmail: number;
  noPhone: number;
  noAddress: number;
  noOrganization: number;
  overdue: number;
  noConsent: number;
  avgCompleteness: number;
}> {
  const base = { softDelete: false, mergedIntoId: null, ...(officeId ? { officeId } : {}) };
  const [total, noEmail, noPhone, noAddress, noOrganization, overdue, noConsent, avgRows] = await Promise.all([
    prisma.address_book.count({ where: base }),
    prisma.address_book.count({ where: { ...base, email: null } }),
    prisma.address_book.count({ where: { ...base, phone: null } }),
    prisma.address_book.count({ where: { ...base, address: null } }),
    prisma.address_book.count({ where: { ...base, organization: null } }),
    prisma.address_book.count({ where: { ...base, followUpAt: { lte: new Date() } } }),
    prisma.address_book.count({ where: { ...base, consentGiven: false } }),
    prisma.$queryRaw<Array<{ avg_completeness: number | null }>>`
      SELECT ROUND(AVG(
        CASE WHEN email IS NOT NULL THEN 25 ELSE 0 END +
        CASE WHEN phone IS NOT NULL THEN 20 ELSE 0 END +
        CASE WHEN organization IS NOT NULL THEN 15 ELSE 0 END +
        CASE WHEN address IS NOT NULL THEN 10 ELSE 0 END +
        CASE WHEN contact_type IS NOT NULL THEN 8 ELSE 0 END +
        CASE WHEN "jobCt" IS NOT NULL THEN 5 ELSE 0 END +
        CASE WHEN notes IS NOT NULL THEN 5 ELSE 0 END +
        CASE WHEN tags::text != '[]' THEN 5 ELSE 0 END +
        CASE WHEN consent_given = TRUE THEN 5 ELSE 0 END +
        CASE WHEN language_pref IS NOT NULL THEN 2 ELSE 0 END
      )) as avg_completeness
      FROM address_book
      WHERE soft_delete = FALSE AND merged_into_id IS NULL
      ${officeId ? Prisma.sql`AND office_id = ${officeId}` : Prisma.empty}
    `,
  ]);
  const avgCompleteness = Math.round(Number(avgRows[0]?.avg_completeness ?? 0));
  return { total, noEmail, noPhone, noAddress, noOrganization, overdue, noConsent, avgCompleteness };
}

/** Find contacts with similar names or emails for duplicate detection. */
export async function findPotentialDuplicates(
  prisma: PrismaClient,
  contactId: string,
  officeIds?: string[],
): Promise<AddressBookRow[]> {
  const contact = await prisma.address_book.findUnique({
    where: { id: contactId },
    select: { firstName: true, lastName: true, email: true },
  });
  if (!contact) return [];

  const candidates = await prisma.address_book.findMany({
    where: {
      id: { not: contactId },
      softDelete: false,
      mergedIntoId: null,
      ...(officeIds ? { officeId: { in: officeIds } } : {}),
      OR: [
        { firstName: { equals: contact.firstName, mode: 'insensitive' } },
        ...(contact.email ? [{ email: { equals: contact.email, mode: Prisma.QueryMode.insensitive } }] : []),
      ],
    },
    select: DEFAULT_SELECT,
    take: 10,
  });

  return candidates as AddressBookRow[];
}
