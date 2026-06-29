// Coverage gap tests for address-book.service — targets the exported functions
// the existing address-book.service.test.ts does not exercise: geocode-bearing
// create/update paths, hard delete, export, import, tags, duplicates, merge,
// saved searches, data quality, and relationship removal.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/address-book.repository';
import * as geocoding from './geocoding.service';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/office.repository', () => ({
  getOfficeIdsWithDescendants: vi.fn((_p: unknown, ids: string[]) => Promise.resolve(ids)),
}));

vi.mock('./geocoding.service', () => ({ geocode: vi.fn() }));

vi.mock('../repositories/address-book.repository', () => ({
  findAllContacts: vi.fn(),
  findContactById: vi.fn(),
  createContact: vi.fn(),
  updateContact: vi.fn(),
  softDeleteContact: vi.fn(),
  hardDeleteContact: vi.fn(),
  bulkUpsertContacts: vi.fn(),
  mergeContacts: vi.fn(),
  findManyForExport: vi.fn(),
  findUniqueTags: vi.fn(),
  findPotentialDuplicates: vi.fn(),
  countContactsByQuality: vi.fn(),
  listSavedSearches: vi.fn(),
  createSavedSearch: vi.fn(),
  deleteSavedSearch: vi.fn(),
  listCommsLog: vi.fn(),
  createCommsLog: vi.fn(),
  listRelationships: vi.fn(),
  createRelationship: vi.fn(),
  deleteRelationship: vi.fn(),
}));

import {
  createContactService,
  updateContactService,
  hardDeleteContactService,
  exportContactsService,
  importContactsService,
  listTagsService,
  detectDuplicatesService,
  mergeContactsService,
  listSavedSearchesService,
  createSavedSearchService,
  deleteSavedSearchService,
  getDataQualityService,
  removeRelationship,
} from './address-book.service';
import { ForbiddenError, NotFoundError } from '../http/errors';

const ctx = {
  requestId: 'r1',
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
  id: 'c1', firstName: 'Ana', lastName: 'García', email: 'ana@test.com', phone: null,
  emails: [], phones: [], organization: null, gravatarHash: null, linkedEntityType: null,
  linkedEntityId: null, address: null, contactTypeCt: null, officeId: 'o1', jobCt: null,
  notes: null, latitude: null, longitude: null, geocodedAt: null, geocodingProvider: null,
  status: true, softDelete: false, createdAt: new Date(), createdBy: 'u1', updatedBy: null,
  version: 0, tags: [], aiScore: null, followUpAt: null, lastContactedAt: null,
  mergedIntoId: null, enrichedJson: null, consentGiven: false, consentDate: null,
  languagePref: null, accessibilityNotes: null,
};

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset().mockResolvedValue(true);
  vi.mocked(geocoding.geocode).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('address-book.service — createContactService geocode path', () => {
  it('geocodes a non-empty address and forwards the patch', async () => {
    vi.mocked(geocoding.geocode).mockResolvedValue({
      latitude: 1, longitude: 2, provider: 'nominatim',
    } as never);
    vi.mocked(repo.createContact).mockResolvedValue(fakeContact);
    await createContactService(ctx, ROLES, 'u1', { firstName: 'Ana', lastName: 'G', address: '1 St' });
    expect(geocoding.geocode).toHaveBeenCalled();
    expect(repo.createContact).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ geocode: expect.objectContaining({ latitude: 1, longitude: 2 }) }),
    );
  });

  it('skips geocoding when no address is supplied', async () => {
    vi.mocked(repo.createContact).mockResolvedValue(fakeContact);
    await createContactService(ctx, ROLES, 'u1', { firstName: 'Ana', lastName: 'G' });
    expect(geocoding.geocode).not.toHaveBeenCalled();
  });
});

describe('address-book.service — updateContactService geocode path', () => {
  it('re-geocodes when the address changes', async () => {
    vi.mocked(repo.findContactById).mockResolvedValue({ ...fakeContact, address: 'old' });
    vi.mocked(geocoding.geocode).mockResolvedValue({ latitude: 5, longitude: 6, provider: 'nominatim' } as never);
    vi.mocked(repo.updateContact).mockResolvedValue(fakeContact);
    await updateContactService(ctx, ROLES, 'c1', 'u1', { address: 'new' });
    expect(geocoding.geocode).toHaveBeenCalled();
    expect(repo.updateContact).toHaveBeenCalledWith(
      ctx.prisma, 'c1',
      expect.objectContaining({ geocode: expect.objectContaining({ latitude: 5 }) }),
    );
  });

  it('clears coordinates when the address is blanked', async () => {
    vi.mocked(repo.findContactById).mockResolvedValue({ ...fakeContact, address: 'old' });
    vi.mocked(repo.updateContact).mockResolvedValue(fakeContact);
    await updateContactService(ctx, ROLES, 'c1', 'u1', { address: '   ' });
    expect(geocoding.geocode).not.toHaveBeenCalled();
    expect(repo.updateContact).toHaveBeenCalledWith(
      ctx.prisma, 'c1',
      expect.objectContaining({ geocode: expect.objectContaining({ latitude: null, longitude: null }) }),
    );
  });
});

describe('address-book.service — hardDeleteContactService', () => {
  it('403s when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(hardDeleteContactService(ctx, ROLES, 'c1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('404s when the contact is out of scope', async () => {
    vi.mocked(repo.findContactById).mockResolvedValue(null);
    await expect(hardDeleteContactService(ctx, ROLES, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('hard deletes when found', async () => {
    vi.mocked(repo.findContactById).mockResolvedValue(fakeContact);
    vi.mocked(repo.hardDeleteContact).mockResolvedValue(undefined as never);
    await expect(hardDeleteContactService(ctx, ROLES, 'c1')).resolves.toBeUndefined();
    expect(repo.hardDeleteContact).toHaveBeenCalledWith(ctx.prisma, 'c1');
  });
});

describe('address-book.service — exportContactsService', () => {
  it('403s when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(exportContactsService(ctx, ROLES, 'csv', {})).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('honours a client officeId for an admin (full scope) and clears the bare officeId', async () => {
    // enforce defaults to true → admin → null scope → narrowOfficeScope keeps the
    // requested officeId. The service always moves it onto `officeIds`.
    vi.mocked(repo.findManyForExport).mockResolvedValue([fakeContact]);
    const rows = await exportContactsService(ctx, ROLES, 'csv', { officeId: 'o2' });
    expect(rows).toHaveLength(1);
    expect(repo.findManyForExport).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ officeId: undefined, officeIds: ['o2'] }),
    );
  });
});

describe('address-book.service — importContactsService', () => {
  it('403s when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      importContactsService(ctx, ROLES, 'u1', { rows: [], strategy: 'skip' }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('falls back to the batch officeId and stamps createdBy', async () => {
    vi.mocked(repo.bulkUpsertContacts).mockResolvedValue({ created: 1, updated: 0, skipped: 0 });
    const res = await importContactsService(ctx, ROLES, 'u1', {
      rows: [{ firstName: 'Ana', lastName: 'G' }],
      officeId: 'o5',
      strategy: 'upsert',
    } as never);
    expect(res).toEqual({ created: 1, updated: 0, skipped: 0 });
    expect(repo.bulkUpsertContacts).toHaveBeenCalledWith(
      ctx.prisma,
      [expect.objectContaining({ officeId: 'o5', createdBy: 'u1' })],
      'upsert',
    );
  });
});

describe('address-book.service — listTagsService / getDataQualityService', () => {
  it('listTagsService 403s when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listTagsService(ctx, ROLES)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listTagsService returns the unique tags', async () => {
    vi.mocked(repo.findUniqueTags).mockResolvedValue(['a', 'b']);
    await expect(listTagsService(ctx, ROLES, 'o1')).resolves.toEqual(['a', 'b']);
  });

  it('getDataQualityService returns the quality breakdown', async () => {
    const dq = { total: 10, noEmail: 1, noPhone: 2, noAddress: 3, noOrganization: 4, overdue: 5, noConsent: 6, avgCompleteness: 0.8 };
    vi.mocked(repo.countContactsByQuality).mockResolvedValue(dq);
    await expect(getDataQualityService(ctx, ROLES, 'o1')).resolves.toMatchObject({ total: 10, noEmail: 1 });
  });
});

describe('address-book.service — detectDuplicatesService', () => {
  it('returns mapped duplicate DTOs scoped through narrowOfficeScope', async () => {
    // admin (enforce true) → null scope → the requested officeId is honoured.
    vi.mocked(repo.findPotentialDuplicates).mockResolvedValue([fakeContact]);
    const res = await detectDuplicatesService(ctx, ROLES, 'c1', 'o2');
    expect(res).toHaveLength(1);
    expect(repo.findPotentialDuplicates).toHaveBeenCalledWith(ctx.prisma, 'c1', ['o2']);
  });
});

describe('address-book.service — mergeContactsService', () => {
  it('404s when either contact is out of scope', async () => {
    vi.mocked(repo.findContactById).mockResolvedValueOnce(fakeContact).mockResolvedValueOnce(null);
    await expect(
      mergeContactsService(ctx, ROLES, { targetId: 'c1', sourceId: 'missing' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('merges when both contacts resolve', async () => {
    vi.mocked(repo.findContactById).mockResolvedValue(fakeContact);
    vi.mocked(repo.mergeContacts).mockResolvedValue(undefined as never);
    await expect(
      mergeContactsService(ctx, ROLES, { targetId: 'c1', sourceId: 'c2' }),
    ).resolves.toBeUndefined();
    expect(repo.mergeContacts).toHaveBeenCalledWith(ctx.prisma, 'c1', 'c2');
  });
});

describe('address-book.service — saved searches', () => {
  const savedRow = {
    id: 's1', userId: 'u1', officeId: null, name: 'mine', filters: {}, createdAt: new Date(),
  };

  it('listSavedSearchesService maps rows to DTOs', async () => {
    vi.mocked(repo.listSavedSearches).mockResolvedValue([savedRow] as never);
    const res = await listSavedSearchesService(ctx, ROLES, 'u1');
    expect(res[0]).toMatchObject({ id: 's1', name: 'mine' });
    expect(typeof res[0]?.createdAt).toBe('string');
  });

  it('createSavedSearchService persists and returns a DTO', async () => {
    vi.mocked(repo.createSavedSearch).mockResolvedValue(savedRow as never);
    const res = await createSavedSearchService(ctx, ROLES, 'u1', { name: 'mine', filters: {} } as never);
    expect(res).toMatchObject({ id: 's1' });
    expect(repo.createSavedSearch).toHaveBeenCalledWith(
      ctx.prisma, expect.objectContaining({ userId: 'u1', name: 'mine' }),
    );
  });

  it('deleteSavedSearchService delegates to the repository', async () => {
    vi.mocked(repo.deleteSavedSearch).mockResolvedValue(undefined as never);
    await expect(deleteSavedSearchService(ctx, ROLES, 's1', 'u1')).resolves.toBeUndefined();
    expect(repo.deleteSavedSearch).toHaveBeenCalledWith(ctx.prisma, 's1', 'u1');
  });
});

describe('address-book.service — removeRelationship', () => {
  it('403s when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(removeRelationship(ctx, ROLES, 'r1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('deletes the relationship when permitted', async () => {
    vi.mocked(repo.deleteRelationship).mockResolvedValue(undefined as never);
    await expect(removeRelationship(ctx, ROLES, 'r1')).resolves.toBeUndefined();
    expect(repo.deleteRelationship).toHaveBeenCalledWith(ctx.prisma, 'r1');
  });
});
