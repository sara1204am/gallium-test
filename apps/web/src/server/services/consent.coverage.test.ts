// @vitest-environment jsdom
// jsdom env so isomorphic-dompurify (used by the SEC-04 sanitization in the
// service) runs against a real window instead of lazily loading jsdom itself.
// Coverage gap tests for consent.service — targets the exported functions the
// existing consent.service.test.ts does not exercise:
//   setDefaultTranslationService, deleteTranslationService,
//   acceptActiveStaffConsentService, getActiveStaffAgreementService,
//   exportAcceptancesService, listPendingService (beneficiary branch), and the
//   enrichAcceptances path of listAcceptancesService.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/consent.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/consent.repository', () => ({
  listAgreements: vi.fn(),
  findAgreementById: vi.fn(),
  createAgreement: vi.fn(),
  setAgreementActive: vi.fn(),
  bumpAgreement: vi.fn(),
  addTranslation: vi.fn(),
  setDefaultTranslation: vi.fn(),
  deleteTranslation: vi.fn(),
  recordAcceptance: vi.fn(),
  listAcceptances: vi.fn(),
  listAllAcceptances: vi.fn(),
  listPendingStaff: vi.fn(),
  listPendingSubjects: vi.fn(),
  findActiveStaffAgreement: vi.fn(),
}));

import {
  setDefaultTranslationService,
  deleteTranslationService,
  acceptActiveStaffConsentService,
  getActiveStaffAgreementService,
  exportAcceptancesService,
  listAcceptancesService,
  listPendingService,
} from './consent.service';
import { ForbiddenError, NotFoundError } from '../http/errors';

const userFindMany = vi.fn();
const benFindMany = vi.fn();
const acceptanceFindFirst = vi.fn();

const ctx = {
  requestId: 'r1',
  ip: '10.0.0.1',
  prisma: {
    user: { findMany: userFindMany },
    beneficiary: { findMany: benFindMany },
    consent_acceptance: { findFirst: acceptanceFindFirst },
  } as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: [] },
};

const fakeTranslation = { id: 't1', lang: 'es', agreementId: 'ag1', defaultLang: true, title: 'T', content: 'C' };
const fakeAg = {
  id: 'ag1',
  versionId: 'staff-1.0',
  audience: 'staff' as const,
  isActive: true,
  expiresAt: null,
  translations: [fakeTranslation],
  createdAt: new Date(),
};

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
  userFindMany.mockReset().mockResolvedValue([]);
  benFindMany.mockReset().mockResolvedValue([]);
  acceptanceFindFirst.mockReset().mockResolvedValue(null);
});

describe('consent.service — setDefaultTranslationService', () => {
  it('404s when the agreement is missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById).mockResolvedValue(null);
    await expect(setDefaultTranslationService(ctx, 'ag1', 't1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('404s when the translation does not belong to the agreement', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById).mockResolvedValue(fakeAg as never);
    await expect(setDefaultTranslationService(ctx, 'ag1', 'unknown')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('sets the default and returns the refreshed agreement', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById)
      .mockResolvedValueOnce(fakeAg as never)
      .mockResolvedValueOnce({ ...fakeAg, versionId: 'staff-1.0-d' } as never);
    vi.mocked(repo.setDefaultTranslation).mockResolvedValue(undefined as never);
    const res = await setDefaultTranslationService(ctx, 'ag1', 't1');
    expect(repo.setDefaultTranslation).toHaveBeenCalledWith(ctx.prisma, 'ag1', 't1');
    expect(res).toMatchObject({ versionId: 'staff-1.0-d' });
  });
});

describe('consent.service — deleteTranslationService', () => {
  it('404s when the translation is not in the agreement', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById).mockResolvedValue(fakeAg as never);
    await expect(deleteTranslationService(ctx, 'ag1', 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deletes the translation when present', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById).mockResolvedValue(fakeAg as never);
    vi.mocked(repo.deleteTranslation).mockResolvedValue(undefined as never);
    await expect(deleteTranslationService(ctx, 'ag1', 't1')).resolves.toBeUndefined();
    expect(repo.deleteTranslation).toHaveBeenCalledWith(ctx.prisma, 't1');
  });
});

describe('consent.service — acceptActiveStaffConsentService', () => {
  it('throws ForbiddenError when unauthenticated', async () => {
    await expect(
      acceptActiveStaffConsentService({ ...ctx, user: undefined }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('404s when there is no active staff agreement', async () => {
    vi.mocked(repo.findActiveStaffAgreement).mockResolvedValue(null);
    await expect(acceptActiveStaffConsentService(ctx)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('is idempotent — returns the existing acceptance without recording again', async () => {
    vi.mocked(repo.findActiveStaffAgreement).mockResolvedValue(fakeAg as never);
    acceptanceFindFirst.mockResolvedValue({ id: 'acc-existing' });
    const res = await acceptActiveStaffConsentService(ctx);
    expect(res).toMatchObject({ id: 'acc-existing' });
    expect(repo.recordAcceptance).not.toHaveBeenCalled();
  });

  it('records a new acceptance when none exists yet', async () => {
    vi.mocked(repo.findActiveStaffAgreement).mockResolvedValue(fakeAg as never);
    acceptanceFindFirst.mockResolvedValue(null);
    vi.mocked(repo.recordAcceptance).mockResolvedValue({ id: 'acc-new' } as never);
    const res = await acceptActiveStaffConsentService(ctx);
    expect(repo.recordAcceptance).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ agreementId: 'ag1', subjectType: 'user', subjectId: 'u1' }),
    );
    expect(res).toMatchObject({ id: 'acc-new' });
  });
});

describe('consent.service — getActiveStaffAgreementService', () => {
  it('delegates to the repository', async () => {
    vi.mocked(repo.findActiveStaffAgreement).mockResolvedValue(fakeAg as never);
    await expect(getActiveStaffAgreementService(ctx)).resolves.toMatchObject({ id: 'ag1' });
    expect(repo.findActiveStaffAgreement).toHaveBeenCalledWith(ctx.prisma);
  });
});

describe('consent.service — listAcceptancesService (enrichment)', () => {
  it('resolves subject names for users and beneficiaries', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById).mockResolvedValue(fakeAg as never);
    const acceptedAt = new Date('2026-03-01T00:00:00Z');
    vi.mocked(repo.listAcceptances).mockResolvedValue({
      rows: [
        { id: 'a1', subjectType: 'user', subjectId: 'u9', acceptedAt, ip: '1.1.1.1', translation: { lang: 'es' } },
        { id: 'a2', subjectType: 'beneficiary', subjectId: 'b9', acceptedAt, ip: null, translation: { lang: 'en' } },
      ],
      nextCursor: null,
    } as never);
    userFindMany.mockResolvedValue([{ id: 'u9', firstName: 'Sam', lastName: 'Lee', email: 's@x.org' }]);
    benFindMany.mockResolvedValue([{ id: 'b9', firstName: 'Bea', lastName: 'Ng' }]);

    const res = await listAcceptancesService(ctx, 'ag1', { limit: 10 });
    expect(res.rows).toHaveLength(2);
    expect(res.rows[0]).toMatchObject({ subjectId: 'u9', name: 'Sam Lee', lang: 'es' });
    expect(res.rows[1]).toMatchObject({ subjectId: 'b9', name: 'Bea Ng', lang: 'en' });
  });
});

describe('consent.service — exportAcceptancesService', () => {
  it('404s when the agreement is missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById).mockResolvedValue(null);
    await expect(exportAcceptancesService(ctx, 'ag1', {})).rejects.toBeInstanceOf(NotFoundError);
  });

  it('produces a CSV with a header and a quoted cell when the name has a comma', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById).mockResolvedValue(fakeAg as never);
    const acceptedAt = new Date('2026-03-01T00:00:00Z');
    vi.mocked(repo.listAllAcceptances).mockResolvedValue([
      { id: 'a1', subjectType: 'user', subjectId: 'u9', acceptedAt, ip: null, translation: { lang: 'es' } },
    ] as never);
    userFindMany.mockResolvedValue([{ id: 'u9', firstName: 'Lee, Jr', lastName: '', email: 's@x.org' }]);

    const res = await exportAcceptancesService(ctx, 'ag1', {});
    expect(res.versionId).toBe('staff-1.0');
    const lines = res.csv.split('\n');
    expect(lines[0]).toBe('subjectType,subjectId,name,language,acceptedAt,ip');
    // Comma in the display name forces CSV quoting.
    expect(lines[1]).toContain('"Lee, Jr"');
  });
});

describe('consent.service — listPendingService (beneficiary audience)', () => {
  it('maps pending beneficiary subjects', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById).mockResolvedValue({
      ...fakeAg,
      audience: 'subject',
      isActive: true,
    } as never);
    vi.mocked(repo.listPendingSubjects).mockResolvedValue([
      { id: 'b1', firstName: 'Ana', lastName: 'Ruiz', office: { name: 'HQ' } },
    ] as never);
    const rows = await listPendingService(ctx, 'ag1');
    expect(rows).toEqual([{ id: 'b1', name: 'Ana Ruiz', type: 'beneficiary', office: 'HQ' }]);
  });
});
