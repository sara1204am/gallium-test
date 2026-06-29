import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../http/context';
import * as repo from '../repositories/portal-auth.repository';
import * as consentRepo from '../repositories/consent.repository';
import * as lockout from './account-lockout.service';
import * as session from './session.service';

// ── Boundary mocks ───────────────────────────────────────────────────────────
// Everything below `portal-auth.service` (repos, queues, jwt, side-effects) is
// mocked so the suite is fast and HTTP/DB/Redis-free. bcrypt is left real (its
// hash/compare are deterministic enough for these paths) but the cost only ever
// hits the few success cases.

vi.mock('../repositories/portal-auth.repository', () => ({
  findByUsernameOrEmail: vi.fn(),
  findById: vi.fn(),
  isEmailTaken: vi.fn(),
  isUsernameTaken: vi.fn(),
  firstOfficeId: vi.fn(),
  createBeneficiarySelfSignup: vi.fn(),
  findActiveInvitationByHash: vi.fn(),
  consumeInvitation: vi.fn(),
  createEmailVerification: vi.fn(),
  findActiveEmailVerification: vi.fn(),
  consumeEmailVerification: vi.fn(),
  invalidateEmailVerifications: vi.fn(),
  createPasswordReset: vi.fn(),
  findActivePasswordReset: vi.fn(),
  consumePasswordReset: vi.fn(),
  setPasswordAndBumpSession: vi.fn(),
  recordLogin: vi.fn(),
}));

vi.mock('../repositories/consent.repository', () => ({
  beneficiaryConsentSatisfied: vi.fn(),
}));

vi.mock('./account-lockout.service', () => ({
  isLocked: vi.fn(),
  registerFailedLogin: vi.fn(),
}));

vi.mock('./session.service', () => ({
  generateSessionFamilyId: vi.fn(() => 'fam-1'),
  recordSessionRefresh: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../auth/portal-jwt', () => ({
  signPortalAccessToken: vi.fn().mockResolvedValue('access-token'),
}));

vi.mock('../auth/cookies', () => ({ generateCsrfToken: vi.fn(() => 'csrf-1') }));
vi.mock('../auth/refresh', () => ({ hashIp: vi.fn(() => 'iphash') }));

vi.mock('../queues/email.queue', () => ({ emailQueue: { add: vi.fn().mockResolvedValue(undefined) } }));
vi.mock('../queues/entity-audit.queue', () => ({ entityAuditQueue: { add: vi.fn().mockResolvedValue(undefined) } }));

vi.mock('../mailer/templates/portal-verify-email', () => ({
  renderPortalVerifyEmail: vi.fn(() => ({ subject: 's', text: 't', html: '<p>h</p>' })),
}));
vi.mock('../mailer/templates/portal-reset-password', () => ({
  renderPortalResetPassword: vi.fn(() => ({ subject: 's', text: 't', html: '<p>h</p>' })),
}));

import {
  signup,
  signupWithInvitation,
  verifyEmail,
  resendVerification,
  login,
  forgotPassword,
  resetPassword,
  changePassword,
} from './portal-auth.service';
import { BadRequestError, ConflictError, ForbiddenError, UnauthorizedError } from '../http/errors';
import { emailQueue } from '../queues/email.queue';

const ctx = {
  requestId: 'test-req',
  ip: '127.0.0.1',
  prisma: {
    // `$transaction(fn)` is invoked directly with a fake tx by several flows.
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn({})),
  },
  prismaReplica: null,
  redis: {},
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), child: () => ({ info: vi.fn(), error: vi.fn(), warn: vi.fn() }) },
  user: null,
} as unknown as RequestContext;

// A real bcrypt hash of 'correct-password' (cost 4 for test speed is fine —
// bcrypt.compare verifies it regardless of the cost baked into the hash).
// Generated once; deterministic across runs.
const HASH_OF_CORRECT = '$2a$04$Vc6e8h0CZ8VnMm0ZVnTQveJk2tF1J9q5y9YgY3sV5d.tF9k7m0qWa';

// Build a fake beneficiary row. We don't rely on the real bcrypt hash matching
// for most paths; for login/changePassword success we mock bcrypt.compare via
// the password value (see those tests).
function fakeBeneficiary(over: Partial<repo.PortalAuthBeneficiary> = {}): repo.PortalAuthBeneficiary {
  return {
    id: 'b1',
    email: 'ana@test.com',
    username: 'ana',
    firstName: 'Ana',
    lastName: 'Ruiz',
    password: HASH_OF_CORRECT,
    emailVerified: true,
    status: 'active',
    lockedUntil: null,
    failedLoginCount: 0,
    lastFailedLoginAt: null,
    onboardingCompletedAt: new Date(),
    sessionVersion: 3,
    preferredLanguage: 'en',
    ...over,
  } as unknown as repo.PortalAuthBeneficiary;
}

// bcrypt is real; stub compare per-test instead of fighting hashes.
import bcrypt from 'bcryptjs';

beforeEach(() => {
  vi.clearAllMocks();
  // Default $transaction passthrough must survive clearAllMocks.
  (ctx.prisma.$transaction as ReturnType<typeof vi.fn>).mockImplementation(
    async (fn: (tx: unknown) => Promise<unknown>) => fn({}),
  );
  vi.mocked(session.generateSessionFamilyId).mockReturnValue('fam-1');
});

// ── signup ───────────────────────────────────────────────────────────────────
describe('signup', () => {
  const input = {
    firstName: 'Ana', lastName: 'Ruiz', email: 'Ana@Test.com',
    username: 'ana', password: 'Sup3rSecret!!', locale: 'en' as const,
  } as unknown as Parameters<typeof signup>[1];

  it('throws ConflictError EMAIL_TAKEN when email exists', async () => {
    vi.mocked(repo.isEmailTaken).mockResolvedValue(true);
    await expect(signup(ctx, input)).rejects.toMatchObject({ constructor: ConflictError, code: 'EMAIL_TAKEN' });
  });

  it('throws ConflictError USERNAME_TAKEN when username exists', async () => {
    vi.mocked(repo.isEmailTaken).mockResolvedValue(false);
    vi.mocked(repo.isUsernameTaken).mockResolvedValue(true);
    await expect(signup(ctx, input)).rejects.toMatchObject({ constructor: ConflictError, code: 'USERNAME_TAKEN' });
  });

  it('creates beneficiary, lowercases email, issues verification + audit', async () => {
    vi.mocked(repo.isEmailTaken).mockResolvedValue(false);
    vi.mocked(repo.isUsernameTaken).mockResolvedValue(false);
    vi.mocked(repo.firstOfficeId).mockResolvedValue('o1');
    vi.mocked(repo.createBeneficiarySelfSignup).mockResolvedValue({ id: 'new-b' } as never);

    const res = await signup(ctx, input);
    expect(res).toEqual({ beneficiaryId: 'new-b', email: 'ana@test.com' });
    expect(repo.createBeneficiarySelfSignup).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ email: 'ana@test.com', officeId: 'o1' }),
    );
    expect(repo.createEmailVerification).toHaveBeenCalled();
  });
});

// ── signupWithInvitation ─────────────────────────────────────────────────────
describe('signupWithInvitation', () => {
  const input = { invitationCode: 'raw-code', username: 'ana', password: 'Sup3rSecret!!' };
  const meta = { userAgent: 'UA', ip: '1.2.3.4' };

  it('throws BadRequestError INVALID_TOKEN when the code is unknown', async () => {
    vi.mocked(repo.findActiveInvitationByHash).mockResolvedValue(null);
    await expect(signupWithInvitation(ctx, input, meta)).rejects.toMatchObject({
      constructor: BadRequestError, code: 'INVALID_TOKEN',
    });
  });

  it('throws ConflictError USERNAME_TAKEN', async () => {
    vi.mocked(repo.findActiveInvitationByHash).mockResolvedValue({ id: 'inv', beneficiaryId: 'b1' } as never);
    vi.mocked(repo.isUsernameTaken).mockResolvedValue(true);
    await expect(signupWithInvitation(ctx, input, meta)).rejects.toMatchObject({
      constructor: ConflictError, code: 'USERNAME_TAKEN',
    });
  });

  it('throws INVALID_TOKEN when the beneficiary cannot be re-read after consume', async () => {
    vi.mocked(repo.findActiveInvitationByHash).mockResolvedValue({ id: 'inv', beneficiaryId: 'b1' } as never);
    vi.mocked(repo.isUsernameTaken).mockResolvedValue(false);
    vi.mocked(repo.findById).mockResolvedValue(null);
    await expect(signupWithInvitation(ctx, input, meta)).rejects.toMatchObject({ code: 'INVALID_TOKEN' });
  });

  it('consumes the invitation and returns a session', async () => {
    vi.mocked(repo.findActiveInvitationByHash).mockResolvedValue({ id: 'inv', beneficiaryId: 'b1' } as never);
    vi.mocked(repo.isUsernameTaken).mockResolvedValue(false);
    vi.mocked(repo.findById).mockResolvedValue(fakeBeneficiary());
    const res = await signupWithInvitation(ctx, input, meta);
    expect(repo.consumeInvitation).toHaveBeenCalled();
    expect(res).toMatchObject({ beneficiaryId: 'b1', session: { access: 'access-token', csrf: 'csrf-1', familyId: 'fam-1' } });
  });
});

// ── verifyEmail ──────────────────────────────────────────────────────────────
describe('verifyEmail', () => {
  it('throws BadRequestError EXPIRED_TOKEN for an unknown/expired token', async () => {
    vi.mocked(repo.findActiveEmailVerification).mockResolvedValue(null);
    await expect(verifyEmail(ctx, 'tok')).rejects.toMatchObject({ constructor: BadRequestError, code: 'EXPIRED_TOKEN' });
  });

  it('consumes the verification record on a valid token', async () => {
    vi.mocked(repo.findActiveEmailVerification).mockResolvedValue({ id: 'v1', beneficiaryId: 'b1' } as never);
    await verifyEmail(ctx, 'tok');
    expect(repo.consumeEmailVerification).toHaveBeenCalledWith({}, 'v1', 'b1');
  });
});

// ── resendVerification (enumeration-safe) ────────────────────────────────────
describe('resendVerification', () => {
  it('is a silent no-op for an unknown email', async () => {
    vi.mocked(repo.findByUsernameOrEmail).mockResolvedValue(null);
    await expect(resendVerification(ctx, 'nobody@test.com')).resolves.toBeUndefined();
    expect(repo.createEmailVerification).not.toHaveBeenCalled();
  });

  it('is a silent no-op when already verified', async () => {
    vi.mocked(repo.findByUsernameOrEmail).mockResolvedValue(fakeBeneficiary({ emailVerified: true }));
    await resendVerification(ctx, 'ana@test.com');
    expect(repo.createEmailVerification).not.toHaveBeenCalled();
  });

  it('re-issues verification when unverified', async () => {
    vi.mocked(repo.findByUsernameOrEmail).mockResolvedValue(fakeBeneficiary({ emailVerified: false }));
    await resendVerification(ctx, 'ana@test.com');
    expect(repo.createEmailVerification).toHaveBeenCalled();
  });
});

// ── login (spec §4.3 fixed check order) ──────────────────────────────────────
describe('login', () => {
  const input = { usernameOrEmail: 'ana', password: 'correct-password' } as unknown as Parameters<typeof login>[1];
  const meta = { userAgent: 'UA', ip: '1.2.3.4' };

  it('INVALID_CREDENTIALS when the account does not exist', async () => {
    vi.mocked(repo.findByUsernameOrEmail).mockResolvedValue(null);
    await expect(login(ctx, input, meta)).rejects.toMatchObject({
      constructor: UnauthorizedError, code: 'INVALID_CREDENTIALS',
    });
  });

  it('INVALID_CREDENTIALS when the row has no password', async () => {
    vi.mocked(repo.findByUsernameOrEmail).mockResolvedValue(fakeBeneficiary({ password: null }));
    await expect(login(ctx, input, meta)).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
  });

  it('ACCOUNT_LOCKED (before password compare) when locked', async () => {
    vi.mocked(repo.findByUsernameOrEmail).mockResolvedValue(fakeBeneficiary());
    vi.mocked(lockout.isLocked).mockReturnValue(true);
    await expect(login(ctx, input, meta)).rejects.toMatchObject({
      constructor: ForbiddenError, code: 'ACCOUNT_LOCKED',
    });
  });

  it('INVALID_CREDENTIALS on wrong password, registering a failed login', async () => {
    vi.mocked(repo.findByUsernameOrEmail).mockResolvedValue(fakeBeneficiary());
    vi.mocked(lockout.isLocked).mockReturnValue(false);
    vi.spyOn(bcrypt, 'compare').mockResolvedValue(false as never);
    vi.mocked(lockout.registerFailedLogin).mockResolvedValue({ locked: false, lockedUntil: null });
    await expect(login(ctx, input, meta)).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(lockout.registerFailedLogin).toHaveBeenCalled();
  });

  it('ACCOUNT_LOCKED when the failed login trips the lock', async () => {
    vi.mocked(repo.findByUsernameOrEmail).mockResolvedValue(fakeBeneficiary());
    vi.mocked(lockout.isLocked).mockReturnValue(false);
    vi.spyOn(bcrypt, 'compare').mockResolvedValue(false as never);
    vi.mocked(lockout.registerFailedLogin).mockResolvedValue({ locked: true, lockedUntil: new Date() });
    await expect(login(ctx, input, meta)).rejects.toMatchObject({ code: 'ACCOUNT_LOCKED' });
  });

  it('EMAIL_NOT_VERIFIED when email is unverified', async () => {
    vi.mocked(repo.findByUsernameOrEmail).mockResolvedValue(fakeBeneficiary({ emailVerified: false }));
    vi.mocked(lockout.isLocked).mockReturnValue(false);
    vi.spyOn(bcrypt, 'compare').mockResolvedValue(true as never);
    await expect(login(ctx, input, meta)).rejects.toMatchObject({ code: 'EMAIL_NOT_VERIFIED' });
  });

  it('ACCOUNT_SUSPENDED when status is not active', async () => {
    vi.mocked(repo.findByUsernameOrEmail).mockResolvedValue(fakeBeneficiary({ status: 'inactive' }));
    vi.mocked(lockout.isLocked).mockReturnValue(false);
    vi.spyOn(bcrypt, 'compare').mockResolvedValue(true as never);
    await expect(login(ctx, input, meta)).rejects.toMatchObject({ code: 'ACCOUNT_SUSPENDED' });
  });

  it('CONSENT_REQUIRED when consent is not satisfied', async () => {
    vi.mocked(repo.findByUsernameOrEmail).mockResolvedValue(fakeBeneficiary());
    vi.mocked(lockout.isLocked).mockReturnValue(false);
    vi.spyOn(bcrypt, 'compare').mockResolvedValue(true as never);
    vi.mocked(consentRepo.beneficiaryConsentSatisfied).mockResolvedValue(false);
    await expect(login(ctx, input, meta)).rejects.toMatchObject({ code: 'CONSENT_REQUIRED' });
  });

  it('succeeds: records login, audits, returns a session', async () => {
    vi.mocked(repo.findByUsernameOrEmail).mockResolvedValue(fakeBeneficiary({ onboardingCompletedAt: null }));
    vi.mocked(lockout.isLocked).mockReturnValue(false);
    vi.spyOn(bcrypt, 'compare').mockResolvedValue(true as never);
    vi.mocked(consentRepo.beneficiaryConsentSatisfied).mockResolvedValue(true);
    const res = await login(ctx, input, meta);
    expect(repo.recordLogin).toHaveBeenCalledWith(ctx.prisma, 'b1');
    expect(res).toMatchObject({
      beneficiaryId: 'b1',
      onboardingCompleted: false,
      session: { access: 'access-token', csrf: 'csrf-1', familyId: 'fam-1' },
    });
  });
});

// ── forgotPassword (enumeration-safe) ────────────────────────────────────────
describe('forgotPassword', () => {
  it('no-op for an unknown email (no token created)', async () => {
    vi.mocked(repo.findByUsernameOrEmail).mockResolvedValue(null);
    await expect(forgotPassword(ctx, 'nobody@test.com')).resolves.toBeUndefined();
    expect(repo.createPasswordReset).not.toHaveBeenCalled();
  });

  it('no-op when the beneficiary has no email', async () => {
    vi.mocked(repo.findByUsernameOrEmail).mockResolvedValue(fakeBeneficiary({ email: null }));
    await forgotPassword(ctx, 'ana@test.com');
    expect(repo.createPasswordReset).not.toHaveBeenCalled();
  });

  it('creates a reset token and queues the reset email', async () => {
    vi.mocked(repo.findByUsernameOrEmail).mockResolvedValue(fakeBeneficiary());
    await forgotPassword(ctx, 'ana@test.com');
    expect(repo.createPasswordReset).toHaveBeenCalled();
    expect(vi.mocked(emailQueue.add)).toHaveBeenCalledWith('send', expect.objectContaining({ to: 'ana@test.com' }));
  });
});

// ── resetPassword ────────────────────────────────────────────────────────────
describe('resetPassword', () => {
  it('throws BadRequestError EXPIRED_TOKEN for an invalid token', async () => {
    vi.mocked(repo.findActivePasswordReset).mockResolvedValue(null);
    await expect(resetPassword(ctx, 'tok', 'NewSecret!!1')).rejects.toMatchObject({
      constructor: BadRequestError, code: 'EXPIRED_TOKEN',
    });
  });

  it('consumes the reset record (hashing the new password) on a valid token', async () => {
    vi.mocked(repo.findActivePasswordReset).mockResolvedValue({ id: 'r1', beneficiaryId: 'b1' } as never);
    await resetPassword(ctx, 'tok', 'NewSecret!!1');
    expect(repo.consumePasswordReset).toHaveBeenCalledWith({}, 'r1', 'b1', expect.any(String));
  });
});

// ── changePassword ───────────────────────────────────────────────────────────
describe('changePassword', () => {
  const meta = { userAgent: 'UA', ip: '1.2.3.4' };

  it('INVALID_CREDENTIALS (Unauthorized) when the beneficiary is missing', async () => {
    vi.mocked(repo.findById).mockResolvedValue(null);
    await expect(changePassword(ctx, 'b1', 'cur', 'NewSecret!!1', meta)).rejects.toMatchObject({
      constructor: UnauthorizedError, code: 'INVALID_CREDENTIALS',
    });
  });

  it('BadRequest INVALID_CREDENTIALS when the current password is wrong', async () => {
    vi.mocked(repo.findById).mockResolvedValue(fakeBeneficiary());
    vi.spyOn(bcrypt, 'compare').mockResolvedValue(false as never);
    await expect(changePassword(ctx, 'b1', 'wrong', 'NewSecret!!1', meta)).rejects.toMatchObject({
      constructor: BadRequestError, code: 'INVALID_CREDENTIALS',
    });
  });

  it('bumps the session and returns a fresh session on success', async () => {
    vi.mocked(repo.findById)
      .mockResolvedValueOnce(fakeBeneficiary())
      .mockResolvedValueOnce(fakeBeneficiary({ sessionVersion: 4 }));
    vi.spyOn(bcrypt, 'compare').mockResolvedValue(true as never);
    const res = await changePassword(ctx, 'b1', 'cur', 'NewSecret!!1', meta);
    expect(repo.setPasswordAndBumpSession).toHaveBeenCalledWith(ctx.prisma, 'b1', expect.any(String));
    expect(res).toMatchObject({ access: 'access-token', csrf: 'csrf-1', familyId: 'fam-1' });
  });

  it('UnauthorizedError when the re-read after bump returns nothing', async () => {
    vi.mocked(repo.findById)
      .mockResolvedValueOnce(fakeBeneficiary())
      .mockResolvedValueOnce(null);
    vi.spyOn(bcrypt, 'compare').mockResolvedValue(true as never);
    await expect(changePassword(ctx, 'b1', 'cur', 'NewSecret!!1', meta)).rejects.toMatchObject({
      constructor: UnauthorizedError, code: 'INVALID_CREDENTIALS',
    });
  });
});
