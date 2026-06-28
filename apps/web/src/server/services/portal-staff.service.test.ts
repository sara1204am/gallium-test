import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../http/context';

// ── Boundary mocks ───────────────────────────────────────────────────────────
// portal-staff.service talks straight to Prisma + the email queue + mail
// renderers. Mock the queue + renderers; the Prisma client is a hand-rolled
// fake on the ctx so each test controls exactly what the DB "returns".

vi.mock('../queues/email.queue', () => ({ emailQueue: { add: vi.fn().mockResolvedValue(undefined) } }));
vi.mock('../mailer/templates/portal-credentials', () => ({
  renderPortalCredentials: vi.fn(() => ({ subject: 's', text: 't', html: '<p>h</p>' })),
}));
vi.mock('../mailer/templates/portal-invitation', () => ({
  renderPortalInvitation: vi.fn(() => ({ subject: 's', text: 't', html: '<p>h</p>' })),
}));

import {
  getPortalAccountStatus,
  createPortalAccount,
  sendPortalInvitation,
  bulkSendInvitations,
  lockPortalAccount,
  unlockPortalAccount,
} from './portal-staff.service';
import { NotFoundError, ConflictError } from '../http/errors';
import { emailQueue } from '../queues/email.queue';

// Fake Prisma: each model method is a vi.fn() configured per-test.
function makeCtx() {
  const prisma = {
    beneficiary: {
      findFirst: vi.fn(),
      update: vi.fn().mockResolvedValue({}),
    },
    portal_invitation: {
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockResolvedValue({}),
    },
  };
  const ctx = {
    requestId: 'test-req',
    ip: '127.0.0.1',
    prisma,
    prismaReplica: null,
    redis: {},
    logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
    user: { id: 'staff-1', email: 'staff@test.com', roles: ['admin'], officeIds: ['o1'] },
  } as unknown as RequestContext;
  // Return both so tests can poke the typed fakes.
  return { ctx, prisma };
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ── getPortalAccountStatus ───────────────────────────────────────────────────
describe('getPortalAccountStatus', () => {
  it('throws NotFoundError when the beneficiary is missing', async () => {
    const { ctx, prisma } = makeCtx();
    prisma.beneficiary.findFirst.mockResolvedValue(null);
    await expect(getPortalAccountStatus(ctx, 'b1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('maps invitation statuses and reports hasAccount from the password column', async () => {
    const { ctx, prisma } = makeCtx();
    prisma.beneficiary.findFirst.mockResolvedValue({
      id: 'b1', email: 'a@t.com', username: 'ana', firstName: 'Ana', lastName: 'Ruiz',
      status: 'active', emailVerified: true, emailVerifiedAt: new Date(),
      lastLoginAt: null, onboardingCompletedAt: null, lockedUntil: null,
      sessionVersion: 2, password: 'hash', preferredLanguage: 'en',
    });
    const past = new Date(Date.now() - 1000);
    const future = new Date(Date.now() + 100000);
    prisma.portal_invitation.findMany.mockResolvedValue([
      { id: 'i1', email: 'a@t.com', createdAt: new Date(), expiresAt: future, consumedAt: null, revokedAt: new Date() },
      { id: 'i2', email: 'a@t.com', createdAt: new Date(), expiresAt: future, consumedAt: new Date(), revokedAt: null },
      { id: 'i3', email: 'a@t.com', createdAt: new Date(), expiresAt: past, consumedAt: null, revokedAt: null },
      { id: 'i4', email: 'a@t.com', createdAt: new Date(), expiresAt: future, consumedAt: null, revokedAt: null },
    ]);

    const res = await getPortalAccountStatus(ctx, 'b1');
    expect(res.hasAccount).toBe(true);
    expect(res.sessionVersion).toBe(2);
    expect(res.invitations.map((i) => i.status)).toEqual(['revoked', 'used', 'expired', 'pending']);
  });

  it('reports hasAccount=false when there is no password', async () => {
    const { ctx, prisma } = makeCtx();
    prisma.beneficiary.findFirst.mockResolvedValue({
      id: 'b1', email: 'a@t.com', username: null, firstName: 'Ana', lastName: 'Ruiz',
      status: 'active', emailVerified: false, emailVerifiedAt: null,
      lastLoginAt: null, onboardingCompletedAt: null, lockedUntil: null,
      sessionVersion: 0, password: null, preferredLanguage: null,
    });
    const res = await getPortalAccountStatus(ctx, 'b1');
    expect(res.hasAccount).toBe(false);
    expect(res.emailVerified).toBe(false);
  });
});

// ── createPortalAccount ──────────────────────────────────────────────────────
describe('createPortalAccount', () => {
  const input = { username: 'ana', sendCredentialsTo: 'ana@test.com' };

  it('throws NotFoundError when the beneficiary is missing', async () => {
    const { ctx, prisma } = makeCtx();
    prisma.beneficiary.findFirst.mockResolvedValue(null);
    await expect(createPortalAccount(ctx, 'b1', input)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ConflictError account_already_exists when a password is already set', async () => {
    const { ctx, prisma } = makeCtx();
    prisma.beneficiary.findFirst.mockResolvedValue({ id: 'b1', firstName: 'Ana', password: 'hash', preferredLanguage: 'en' });
    await expect(createPortalAccount(ctx, 'b1', input)).rejects.toMatchObject({
      constructor: ConflictError, code: 'account_already_exists',
    });
  });

  it('sets credentials, marks email verified, and queues the credentials email', async () => {
    const { ctx, prisma } = makeCtx();
    prisma.beneficiary.findFirst.mockResolvedValue({ id: 'b1', firstName: 'Ana', password: null, preferredLanguage: 'en' });
    await createPortalAccount(ctx, 'b1', input);
    expect(prisma.beneficiary.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'b1' },
        data: expect.objectContaining({ username: 'ana', emailVerified: true, status: 'active' }),
      }),
    );
    // password column written must be a bcrypt hash, never the raw temp password.
    const data = prisma.beneficiary.update.mock.calls[0]![0].data;
    expect(data.password).toMatch(/^\$2[aby]\$/);
    expect(vi.mocked(emailQueue.add)).toHaveBeenCalledWith('portal-credentials', expect.objectContaining({ to: 'ana@test.com' }));
  });
});

// ── sendPortalInvitation ─────────────────────────────────────────────────────
describe('sendPortalInvitation', () => {
  it('throws NotFoundError when the beneficiary is missing', async () => {
    const { ctx, prisma } = makeCtx();
    prisma.beneficiary.findFirst.mockResolvedValue(null);
    await expect(sendPortalInvitation(ctx, 'b1', { email: 'a@t.com' })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('creates a hashed invitation row (not the raw code) and queues the email', async () => {
    const { ctx, prisma } = makeCtx();
    prisma.beneficiary.findFirst.mockResolvedValue({ id: 'b1', firstName: 'Ana', preferredLanguage: 'en' });
    await sendPortalInvitation(ctx, 'b1', { email: 'a@t.com' });
    const data = prisma.portal_invitation.create.mock.calls[0]![0].data;
    expect(data).toMatchObject({ beneficiaryId: 'b1', email: 'a@t.com', createdById: 'staff-1' });
    expect(data.codeHash).toMatch(/^[0-9a-f]{64}$/); // sha256 hex
    expect(vi.mocked(emailQueue.add)).toHaveBeenCalledWith('portal-invitation', expect.objectContaining({ to: 'a@t.com' }));
  });

  it('falls back to null createdById when there is no staff user', async () => {
    const { ctx, prisma } = makeCtx();
    (ctx as unknown as { user: unknown }).user = null;
    prisma.beneficiary.findFirst.mockResolvedValue({ id: 'b1', firstName: 'Ana', preferredLanguage: 'en' });
    await sendPortalInvitation(ctx, 'b1', { email: 'a@t.com' });
    expect(prisma.portal_invitation.create.mock.calls[0]![0].data.createdById).toBeNull();
  });
});

// ── bulkSendInvitations ──────────────────────────────────────────────────────
describe('bulkSendInvitations', () => {
  it('counts sent vs failed and collects per-item errors across batches', async () => {
    const { ctx, prisma } = makeCtx();
    // 7 items (>1 batch of 5). The 'bad-*' ids resolve to a missing beneficiary → NotFoundError.
    prisma.beneficiary.findFirst.mockImplementation((args: { where: { id: string } }) =>
      Promise.resolve(args.where.id.startsWith('bad') ? null : { id: args.where.id, firstName: 'X', preferredLanguage: 'en' }),
    );
    const items = [
      { beneficiaryId: 'ok1', email: 'a@t.com' },
      { beneficiaryId: 'bad1', email: 'b@t.com' },
      { beneficiaryId: 'ok2', email: 'c@t.com' },
      { beneficiaryId: 'ok3', email: 'd@t.com' },
      { beneficiaryId: 'ok4', email: 'e@t.com' },
      { beneficiaryId: 'bad2', email: 'f@t.com' },
      { beneficiaryId: 'ok5', email: 'g@t.com' },
    ];
    const res = await bulkSendInvitations(ctx, items);
    expect(res.sent).toBe(5);
    expect(res.failed).toBe(2);
    expect(res.errors.map((e) => e.id).sort()).toEqual(['bad1', 'bad2']);
  });

  it('returns zeroed totals for an empty list', async () => {
    const { ctx } = makeCtx();
    await expect(bulkSendInvitations(ctx, [])).resolves.toEqual({ sent: 0, failed: 0, errors: [] });
  });
});

// ── lock / unlock ────────────────────────────────────────────────────────────
describe('lockPortalAccount', () => {
  it('throws NotFoundError when the beneficiary is missing', async () => {
    const { ctx, prisma } = makeCtx();
    prisma.beneficiary.findFirst.mockResolvedValue(null);
    await expect(lockPortalAccount(ctx, 'b1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('sets a far-future lockedUntil', async () => {
    const { ctx, prisma } = makeCtx();
    prisma.beneficiary.findFirst.mockResolvedValue({ id: 'b1' });
    await lockPortalAccount(ctx, 'b1');
    const data = prisma.beneficiary.update.mock.calls[0]![0].data;
    expect((data.lockedUntil as Date).getUTCFullYear()).toBe(9999);
  });
});

describe('unlockPortalAccount', () => {
  it('throws NotFoundError when the beneficiary is missing', async () => {
    const { ctx, prisma } = makeCtx();
    prisma.beneficiary.findFirst.mockResolvedValue(null);
    await expect(unlockPortalAccount(ctx, 'b1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('clears lockedUntil and resets failedLoginCount', async () => {
    const { ctx, prisma } = makeCtx();
    prisma.beneficiary.findFirst.mockResolvedValue({ id: 'b1' });
    await unlockPortalAccount(ctx, 'b1');
    expect(prisma.beneficiary.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ lockedUntil: null, failedLoginCount: 0 }) }),
    );
  });
});
