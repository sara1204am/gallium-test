// @vitest-environment jsdom
// jsdom env so isomorphic-dompurify (used by the SEC-04 sanitization in the
// service) runs against a real window instead of lazily loading jsdom itself.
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
  listAgreementsService,
  getAgreementService,
  createAgreementService,
  setAgreementActiveService,
  bumpAgreementService,
  addTranslationService,
  recordAcceptanceService,
  listAcceptancesService,
  listPendingService,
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

const fakeAg = {
  id: 'ag1',
  versionId: 'staff-1.0',
  audience: 'staff' as const,
  isActive: false,
  expiresAt: null,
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

describe('consent.service — ACL + core rules', () => {
  it('listAgreementsService throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listAgreementsService(ctx)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listAgreementsService passes audience filter through', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.listAgreements).mockResolvedValue([fakeAg] as never);
    await listAgreementsService(ctx, 'subject');
    expect(repo.listAgreements).toHaveBeenCalledWith(ctx.prisma, 'subject');
  });

  it('getAgreementService throws NotFoundError when missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById).mockResolvedValue(null);
    await expect(getAgreementService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('createAgreementService requires write and creates', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      createAgreementService(ctx, { versionId: 'staff-1.0', audience: 'staff' }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.createAgreement).mockResolvedValue(fakeAg as never);
    await expect(
      createAgreementService(ctx, { versionId: 'staff-1.0', audience: 'staff' }),
    ).resolves.toMatchObject({ id: 'ag1' });
  });

  it('setAgreementActiveService blocks activation with no translations', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById).mockResolvedValue({ ...fakeAg, translations: [] } as never);
    await expect(setAgreementActiveService(ctx, 'ag1', true)).rejects.toBeInstanceOf(ConflictError);
  });

  it('setAgreementActiveService activates with translations (one active per audience)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById)
      .mockResolvedValueOnce({ ...fakeAg, translations: [fakeTranslation] } as never)
      .mockResolvedValueOnce({ ...fakeAg, isActive: true, translations: [fakeTranslation] } as never);
    vi.mocked(repo.setAgreementActive).mockResolvedValue(undefined);
    const result = await setAgreementActiveService(ctx, 'ag1', true);
    expect(repo.setAgreementActive).toHaveBeenCalledWith(ctx.prisma, 'ag1', 'staff', true);
    expect(result).toMatchObject({ isActive: true });
  });

  it('bumpAgreementService returns the new child', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.bumpAgreement).mockResolvedValue({ ...fakeAg, id: 'ag2', versionId: 'staff-1.1' } as never);
    await expect(bumpAgreementService(ctx, 'ag1')).resolves.toMatchObject({ versionId: 'staff-1.1' });
  });

  it('bumpAgreementService 404s when parent missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.bumpAgreement).mockResolvedValue(null);
    await expect(bumpAgreementService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('addTranslationService 404s when agreement missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById).mockResolvedValue(null);
    await expect(
      addTranslationService(ctx, 'missing', { lang: 'es', defaultLang: false, title: 'T', content: 'C' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('consent.service — acceptance', () => {
  it('rejects acceptance against an inactive/missing agreement', async () => {
    vi.mocked(repo.findAgreementById).mockResolvedValue(null);
    await expect(
      recordAcceptanceService(ctx, 'missing', { subjectType: 'beneficiary', subjectId: 's1', translationId: 't1' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rejects acceptance when translation not in agreement', async () => {
    vi.mocked(repo.findAgreementById).mockResolvedValue({ ...fakeAg, isActive: true, translations: [fakeTranslation] } as never);
    await expect(
      recordAcceptanceService(ctx, 'ag1', { subjectType: 'beneficiary', subjectId: 's1', translationId: 'wrong' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('records acceptance when active + valid translation', async () => {
    vi.mocked(repo.findAgreementById).mockResolvedValue({ ...fakeAg, isActive: true, translations: [fakeTranslation] } as never);
    vi.mocked(repo.recordAcceptance).mockResolvedValue({ id: 'acc1' } as never);
    const result = await recordAcceptanceService(ctx, 'ag1', { subjectType: 'beneficiary', subjectId: 's1', translationId: 't1' });
    expect(result).toMatchObject({ id: 'acc1' });
  });
});

describe('consent.service — acceptances list + pending', () => {
  it('listAcceptancesService returns enriched rows (empty page needs no prisma)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById).mockResolvedValue(fakeAg as never);
    vi.mocked(repo.listAcceptances).mockResolvedValue({ rows: [], nextCursor: null } as never);
    await expect(listAcceptancesService(ctx, 'ag1', { limit: 10 })).resolves.toEqual({ rows: [], nextCursor: null });
  });

  it('listPendingService returns [] for inactive agreements', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById).mockResolvedValue({ ...fakeAg, isActive: false } as never);
    await expect(listPendingService(ctx, 'ag1')).resolves.toEqual([]);
  });

  it('listPendingService maps staff users when active', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById).mockResolvedValue({ ...fakeAg, isActive: true } as never);
    vi.mocked(repo.listPendingStaff).mockResolvedValue([
      { id: 'u2', firstName: 'Amara', lastName: 'Okafor', email: 'a@x.org', roleMapping: [{ role: { name: 'Editor' } }] },
    ] as never);
    const rows = await listPendingService(ctx, 'ag1');
    expect(rows).toEqual([{ id: 'u2', name: 'Amara Okafor', type: 'user', role: 'Editor', email: 'a@x.org' }]);
  });
});

// SEC-04: WYSIWYG/AI HTML is persisted, so it must be sanitized server-side on
// write (not only on render). These would fail without sanitizeContent().
describe('consent.service — content sanitization on write (SEC-04)', () => {
  // Capture the `content` the service hands to the repository.
  async function persistedContent(content: string): Promise<string> {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAgreementById).mockResolvedValue(fakeAg as never);
    vi.mocked(repo.addTranslation).mockImplementation(async (_p, data) => data as never);
    await addTranslationService(ctx, 'ag1', { lang: 'en', defaultLang: true, title: 'T', content });
    const call = vi.mocked(repo.addTranslation).mock.calls.at(-1);
    return (call?.[1] as { content: string }).content;
  }

  it('strips <script> before persisting', async () => {
    const stored = await persistedContent('<p>Hi</p><script>alert(1)</script>');
    expect(stored).not.toContain('<script');
    expect(stored).not.toContain('alert(1)');
    expect(stored).toContain('<p>Hi</p>');
  });

  it('strips onerror= event handlers', async () => {
    const stored = await persistedContent('<img src=x onerror="alert(1)">');
    expect(stored).not.toContain('onerror');
    expect(stored).not.toContain('alert(1)');
  });

  it('drops javascript: scheme links', async () => {
    const stored = await persistedContent('<a href="javascript:alert(1)">x</a>');
    expect(stored).not.toContain('javascript:');
  });

  it('keeps allowed formatting tags and safe hrefs', async () => {
    const stored = await persistedContent('<h2>Title</h2><a href="https://ok.test">link</a>');
    expect(stored).toContain('<h2>Title</h2>');
    expect(stored).toContain('https://ok.test');
  });
});
