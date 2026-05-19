import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/address-book.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

// office-scope's descendant expansion — passthrough (no descendants in fixtures).
vi.mock('../repositories/office.repository', () => ({
  getOfficeIdsWithDescendants: vi.fn((_p: unknown, ids: string[]) => Promise.resolve(ids)),
}));

vi.mock('../repositories/address-book.repository', () => ({
  findAllContacts: vi.fn(),
  findContactById: vi.fn(),
  createContact: vi.fn(),
  updateContact: vi.fn(),
  softDeleteContact: vi.fn(),
  listCommsLog: vi.fn(),
  createCommsLog: vi.fn(),
  listRelationships: vi.fn(),
  createRelationship: vi.fn(),
  deleteRelationship: vi.fn(),
}));

import {
  listContacts,
  getContact,
  createContactService,
  updateContactService,
  deleteContactService,
  listContactComms,
  addCommsLog,
  listContactRelationships,
  addRelationship,
} from './address-book.service';
import { ForbiddenError, NotFoundError } from '../http/errors';

const ctx = {
  requestId: 'test-req',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn(), error: vi.fn() }) } as never,
  user: { id: 'u1', email: 'e@e.com', roles: ['editor'], officeIds: ['o1'] },
};

const ROLES = ['editor'];

const fakeContact: repo.AddressBookRow = {
  id: 'c1',
  firstName: 'Ana',
  lastName: 'García',
  email: 'ana@test.com',
  phone: null,
  emails: ['ana@test.com'],
  phones: [],
  organization: null,
  gravatarHash: null,
  linkedEntityType: null,
  linkedEntityId: null,
  address: null,
  contactTypeCt: null,
  officeId: null,
  jobCt: null,
  notes: null,
  latitude: null,
  longitude: null,
  geocodedAt: null,
  geocodingProvider: null,
  status: true,
  softDelete: false,
  createdAt: new Date(),
  createdBy: 'u1',
  updatedBy: null,
  version: 0,
  tags: [],
  aiScore: null,
  followUpAt: null,
  lastContactedAt: null,
  mergedIntoId: null,
  enrichedJson: null,
  consentGiven: false,
  consentDate: null,
  languagePref: null,
  accessibilityNotes: null,
};

const fakeComms = {
  id: 'cm1', contactId: 'c1', userId: 'u1', actionType: 'note',
  direction: null, subject: null, body: 'hello', createdAt: new Date(),
} satisfies repo.CommsLogRow;

const fakeRel = {
  id: 'r1', fromId: 'c1', toId: 'c2', relationshipType: 'colleague',
} satisfies repo.RelationshipRow;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('address-book.service — Casbin enforcement', () => {
  describe('listContacts', () => {
    it('throws ForbiddenError when read is denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(listContacts(ctx, ROLES, { limit: 10 })).rejects.toMatchObject({
        constructor: ForbiddenError,
        code: 'address_book_read_denied',
      });
    });

    it('returns contacts when permitted', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findAllContacts).mockResolvedValue({ items: [fakeContact], nextCursor: null });
      const result = await listContacts(ctx, ROLES, { limit: 10 });
      expect(result.items).toHaveLength(1);
      expect(result.items[0]?.id).toBe('c1');
    });
  });

  describe('getContact', () => {
    it('throws ForbiddenError when read is denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(getContact(ctx, ROLES, 'c1')).rejects.toMatchObject({
        constructor: ForbiddenError,
        code: 'address_book_read_denied',
      });
    });

    it('throws NotFoundError when contact does not exist', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findContactById).mockResolvedValue(null);
      await expect(getContact(ctx, ROLES, 'missing')).rejects.toBeInstanceOf(NotFoundError);
    });

    it('returns contact when found and permitted', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findContactById).mockResolvedValue(fakeContact);
      await expect(getContact(ctx, ROLES, 'c1')).resolves.toMatchObject({ id: 'c1' });
    });
  });

  describe('createContactService', () => {
    it('throws ForbiddenError when write is denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(
        createContactService(ctx, ROLES, 'u1', { firstName: 'Ana', lastName: 'García' }),
      ).rejects.toMatchObject({
        constructor: ForbiddenError,
        code: 'address_book_write_denied',
      });
    });

    it('creates contact when permitted', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.createContact).mockResolvedValue(fakeContact);
      const result = await createContactService(ctx, ROLES, 'u1', { firstName: 'Ana', lastName: 'García' });
      expect(result.id).toBe('c1');
    });
  });

  describe('updateContactService', () => {
    it('throws ForbiddenError when write is denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(updateContactService(ctx, ROLES, 'c1', 'u1', { firstName: 'Ana' })).rejects.toMatchObject({
        constructor: ForbiddenError,
        code: 'address_book_write_denied',
      });
    });

    it('throws NotFoundError when contact does not exist', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findContactById).mockResolvedValue(null);
      await expect(updateContactService(ctx, ROLES, 'missing', 'u1', { firstName: 'Ana' })).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('deleteContactService', () => {
    it('throws ForbiddenError when write is denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(deleteContactService(ctx, ROLES, 'c1')).rejects.toMatchObject({
        constructor: ForbiddenError,
        code: 'address_book_write_denied',
      });
    });

    it('throws NotFoundError when contact does not exist', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findContactById).mockResolvedValue(null);
      await expect(deleteContactService(ctx, ROLES, 'missing')).rejects.toBeInstanceOf(NotFoundError);
    });

    it('soft-deletes when permitted and found', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findContactById).mockResolvedValue(fakeContact);
      vi.mocked(repo.softDeleteContact).mockResolvedValue(undefined);
      await expect(deleteContactService(ctx, ROLES, 'c1')).resolves.toBeUndefined();
      expect(repo.softDeleteContact).toHaveBeenCalledWith({}, 'c1');
    });
  });

  describe('listContactComms', () => {
    it('throws ForbiddenError when read is denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(listContactComms(ctx, ROLES, 'c1', {})).rejects.toMatchObject({
        constructor: ForbiddenError,
        code: 'address_book_read_denied',
      });
    });

    it('throws NotFoundError when contact does not exist', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findContactById).mockResolvedValue(null);
      await expect(listContactComms(ctx, ROLES, 'missing', {})).rejects.toBeInstanceOf(NotFoundError);
    });

    it('returns comms log when permitted', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findContactById).mockResolvedValue(fakeContact);
      vi.mocked(repo.listCommsLog).mockResolvedValue({ items: [fakeComms], nextCursor: null });
      const result = await listContactComms(ctx, ROLES, 'c1', {});
      expect(result.items).toHaveLength(1);
    });
  });

  describe('addCommsLog', () => {
    it('throws ForbiddenError when write is denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(addCommsLog(ctx, ROLES, 'u1', 'c1', { actionType: 'note' })).rejects.toMatchObject({
        constructor: ForbiddenError,
        code: 'address_book_write_denied',
      });
    });
  });

  describe('listContactRelationships', () => {
    it('throws ForbiddenError when read is denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(listContactRelationships(ctx, ROLES, 'c1')).rejects.toMatchObject({
        constructor: ForbiddenError,
        code: 'address_book_read_denied',
      });
    });

    it('returns relationships when permitted', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findContactById).mockResolvedValue(fakeContact);
      vi.mocked(repo.listRelationships).mockResolvedValue([fakeRel]);
      const result = await listContactRelationships(ctx, ROLES, 'c1');
      expect(result).toHaveLength(1);
      expect(result[0]?.id).toBe('r1');
    });
  });

  describe('addRelationship', () => {
    it('throws ForbiddenError when write is denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(
        addRelationship(ctx, ROLES, 'c1', { toId: 'c2', relationshipType: 'colleague' }),
      ).rejects.toMatchObject({
        constructor: ForbiddenError,
        code: 'address_book_write_denied',
      });
    });

    it('throws NotFoundError when either contact does not exist', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findContactById).mockResolvedValue(null);
      await expect(
        addRelationship(ctx, ROLES, 'c1', { toId: 'missing', relationshipType: 'colleague' }),
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });
});

// ─── Cross-tenant isolation (multitenancy) ───────────────────────────────────
//
// A user from office o1 must never resolve a contact in office o2 by id. The
// repository applies the real `officeId IN (...)` filter; `scopedFind` below
// reproduces it so the service's office-scope wiring is what is under test.

const contactO1 = { ...fakeContact, id: 'c1', officeId: 'o1' } satisfies repo.AddressBookRow;
const contactO2 = { ...fakeContact, id: 'c-o2', officeId: 'o2' } satisfies repo.AddressBookRow;

/** Stand-in for `findContactById` that honours the `officeIds` filter. */
function scopedFind(
  _prisma: unknown,
  id: string,
  opts?: { officeIds?: string[] },
): Promise<repo.AddressBookRow | null> {
  const row = id === 'c1' ? contactO1 : id === 'c-o2' ? contactO2 : null;
  if (!row) return Promise.resolve(null);
  if (opts?.officeIds && !opts.officeIds.includes(row.officeId ?? '')) {
    return Promise.resolve(null);
  }
  return Promise.resolve(row);
}

/** Casbin stub: caller has the action but is NOT an office admin (scoped). */
const scopedEnforce = (_roles: string[], _resource: string, action: string) =>
  Promise.resolve(action !== 'admin');

describe('address-book.service — cross-tenant isolation', () => {
  it('getContact scopes the lookup to the caller offices', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findContactById).mockImplementation(scopedFind);
    await getContact(ctx, ROLES, 'c1');
    expect(repo.findContactById).toHaveBeenCalledWith(
      {},
      'c1',
      expect.objectContaining({ officeIds: ['o1'] }),
    );
  });

  it('getContact — a contact in another office is 404, not an IDOR leak', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findContactById).mockImplementation(scopedFind);
    await expect(getContact(ctx, ROLES, 'c-o2')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('admin bypasses office scope (cross-office read allowed)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true); // admin: every enforce passes
    vi.mocked(repo.findContactById).mockImplementation(scopedFind);
    await expect(getContact(ctx, ROLES, 'c-o2')).resolves.toMatchObject({ id: 'c-o2' });
  });

  it('updateContactService — a target in another office is 404', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findContactById).mockImplementation(scopedFind);
    await expect(
      updateContactService(ctx, ROLES, 'c-o2', 'u1', { firstName: 'Eve' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('updateContactService — blocks reassigning a contact to an office outside scope', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findContactById).mockImplementation(scopedFind);
    await expect(
      updateContactService(ctx, ROLES, 'c1', 'u1', { officeId: 'o2' }),
    ).rejects.toMatchObject({ constructor: ForbiddenError, code: 'address_book_office_reassign_denied' });
  });

  it('deleteContactService — a target in another office is 404', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findContactById).mockImplementation(scopedFind);
    await expect(deleteContactService(ctx, ROLES, 'c-o2')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('addRelationship — a counterpart in another office is 404', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findContactById).mockImplementation(scopedFind);
    await expect(
      addRelationship(ctx, ROLES, 'c1', { toId: 'c-o2', relationshipType: 'colleague' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('listContacts scopes to caller offices and drops a client-supplied officeId', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findAllContacts).mockResolvedValue({ items: [], nextCursor: null });
    await listContacts(ctx, ROLES, { limit: 10, officeId: 'o2-not-mine' });
    expect(repo.findAllContacts).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ officeId: undefined, officeIds: ['o1'] }),
    );
  });
});
