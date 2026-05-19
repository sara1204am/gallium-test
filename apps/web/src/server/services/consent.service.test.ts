import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/consent.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/consent.repository', () => ({
  listAgreements: vi.fn(),
  findAgreementById: vi.fn(),
  createAgreement: vi.fn(),
  setAgreementActive: vi.fn(),
  addTranslation: vi.fn(),
  recordAcceptance: vi.fn(),
  listAcceptances: vi.fn(),
}));

import {
  listAgreementsService,
  getAgreementService,
  createAgreementService,
  setAgreementActiveService,
  addTranslationService,
  recordAcceptanceService,
  listAcceptancesService,
} from './consent.service';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: [] },
};

const ctxNoUser = { ...ctx, user: undefined };

const fakeAg = {
  id: 'ag1',
  versionId: 'v1',
  isActive: false,
  translations: [] as Array<{ id: string; lang: string }>,
  createdAt: new Date(),
};

const fakeTranslation = { id: 't1', lang: 'es', agreementId: 'ag1', defaultLang: false, title: 'T', content: 'C' };

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('consent.service — ACL enforcement', () => {
  describe('listAgreementsService', () => {
    it('throws ForbiddenError when read denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(listAgreementsService(ctx)).rejects.toBeInstanceOf(ForbiddenError);
    });

    it('returns agreements when permitted', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.listAgreements).mockResolvedValue([fakeAg] as never);
      const result = await listAgreementsService(ctx);
      expect(result).toHaveLength(1);
    });
  });

  describe('getAgreementService', () => {
    it('throws ForbiddenError when read denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(getAgreementService(ctx, 'ag1')).rejects.toBeInstanceOf(ForbiddenError);
    });

    it('throws NotFoundError when agreement does not exist', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findAgreementById).mockResolvedValue(null);
      await expect(getAgreementService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
    });

    it('returns agreement when found and permitted', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findAgreementById).mockResolvedValue(fakeAg as never);
      await expect(getAgreementService(ctx, 'ag1')).resolves.toMatchObject({ id: 'ag1' });
    });
  });

  describe('createAgreementService', () => {
    it('throws ForbiddenError when write denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(createAgreementService(ctx, { versionId: 'v1' })).rejects.toBeInstanceOf(ForbiddenError);
    });

    it('creates agreement when permitted', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.createAgreement).mockResolvedValue(fakeAg as never);
      await expect(createAgreementService(ctx, { versionId: 'v1' })).resolves.toMatchObject({ id: 'ag1' });
    });
  });

  describe('setAgreementActiveService', () => {
    it('throws ForbiddenError when write denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(setAgreementActiveService(ctx, 'ag1', true)).rejects.toBeInstanceOf(ForbiddenError);
    });

    it('throws NotFoundError when agreement does not exist', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findAgreementById).mockResolvedValue(null);
      await expect(setAgreementActiveService(ctx, 'missing', true)).rejects.toBeInstanceOf(NotFoundError);
    });

    it('throws ConflictError when activating with no translations', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findAgreementById).mockResolvedValue({ ...fakeAg, translations: [] } as never);
      await expect(setAgreementActiveService(ctx, 'ag1', true)).rejects.toBeInstanceOf(ConflictError);
    });

    it('activates agreement when has translations', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findAgreementById)
        .mockResolvedValueOnce({ ...fakeAg, translations: [fakeTranslation] } as never)
        .mockResolvedValueOnce({ ...fakeAg, isActive: true, translations: [fakeTranslation] } as never);
      vi.mocked(repo.setAgreementActive).mockResolvedValue(undefined);
      const result = await setAgreementActiveService(ctx, 'ag1', true);
      expect(result).toMatchObject({ isActive: true });
    });

    it('deactivates agreement without translations check', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findAgreementById)
        .mockResolvedValueOnce({ ...fakeAg, isActive: true, translations: [] } as never)
        .mockResolvedValueOnce({ ...fakeAg, isActive: false } as never);
      vi.mocked(repo.setAgreementActive).mockResolvedValue(undefined);
      const result = await setAgreementActiveService(ctx, 'ag1', false);
      expect(result).toMatchObject({ isActive: false });
    });
  });

  describe('addTranslationService', () => {
    it('throws ForbiddenError when write denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(
        addTranslationService(ctx, 'ag1', { lang: 'es', defaultLang: false, title: 'T', content: 'C' }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it('throws NotFoundError when agreement does not exist', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findAgreementById).mockResolvedValue(null);
      await expect(
        addTranslationService(ctx, 'missing', { lang: 'es', defaultLang: false, title: 'T', content: 'C' }),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it('adds translation when permitted and found', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findAgreementById).mockResolvedValue(fakeAg as never);
      vi.mocked(repo.addTranslation).mockResolvedValue(fakeTranslation as never);
      const result = await addTranslationService(ctx, 'ag1', { lang: 'es', defaultLang: false, title: 'T', content: 'C' });
      expect(result).toMatchObject({ id: 't1' });
    });
  });

  describe('recordAcceptanceService', () => {
    it('throws NotFoundError when agreement not found or inactive', async () => {
      vi.mocked(repo.findAgreementById).mockResolvedValue(null);
      await expect(
        recordAcceptanceService(ctx, 'missing', { subjectId: 's1', model: 'beneficiary', translationId: 't1' }),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it('throws NotFoundError when translation not in agreement', async () => {
      vi.mocked(repo.findAgreementById).mockResolvedValue({ ...fakeAg, isActive: true, translations: [fakeTranslation] } as never);
      await expect(
        recordAcceptanceService(ctx, 'ag1', { subjectId: 's1', model: 'beneficiary', translationId: 'wrong' }),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it('records acceptance when valid', async () => {
      vi.mocked(repo.findAgreementById).mockResolvedValue({ ...fakeAg, isActive: true, translations: [fakeTranslation] } as never);
      const fakeAcceptance = { id: 'acc1', agreementId: 'ag1', translationId: 't1', subjectId: 's1', model: 'beneficiary', ip: null, createdAt: new Date() };
      vi.mocked(repo.recordAcceptance).mockResolvedValue(fakeAcceptance as never);
      const result = await recordAcceptanceService(ctx, 'ag1', { subjectId: 's1', model: 'beneficiary', translationId: 't1' });
      expect(result).toMatchObject({ id: 'acc1' });
    });
  });

  describe('listAcceptancesService', () => {
    it('throws ForbiddenError when read denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(listAcceptancesService(ctx, 'ag1', { limit: 10 })).rejects.toBeInstanceOf(ForbiddenError);
    });

    it('throws NotFoundError when agreement does not exist', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findAgreementById).mockResolvedValue(null);
      await expect(listAcceptancesService(ctx, 'missing', { limit: 10 })).rejects.toBeInstanceOf(NotFoundError);
    });

    it('returns acceptances when permitted and found', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findAgreementById).mockResolvedValue(fakeAg as never);
      vi.mocked(repo.listAcceptances).mockResolvedValue({ items: [], nextCursor: null } as never);
      await expect(listAcceptancesService(ctx, 'ag1', { limit: 10 })).resolves.toBeDefined();
    });
  });
});

// Ensure ctxNoUser path (user undefined) still hits ForbiddenError on consent read/write
describe('consent.service — unauthenticated path', () => {
  it('listAgreementsService with no user uses empty roles → ForbiddenError', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listAgreementsService(ctxNoUser)).rejects.toBeInstanceOf(ForbiddenError);
  });
});
