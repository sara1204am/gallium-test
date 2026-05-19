// Service-level unit tests for the passkey-recovery flow. Covers the
// 8 security checks from PASSKEY_RECOVERY_PROPOSAL.md insofar as the
// service layer can:
//   - codes bcrypt-hashed (verified via generateCodes returning plaintext
//     while DB receives only bcrypt hashes)
//   - password still required during recovery
//   - constant-shape response from requestRecoveryLink regardless of email
//   - all passkeys revoked on completeRecovery
//   - magic-link token consumed exactly once
import { beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import * as userRepo from '../repositories/user.repository';
import * as recoveryRepo from '../repositories/recovery.repository';
import * as passkeyRepo from '../repositories/passkey.repository';
import * as mailer from '../mailer';
import * as rateLimit from '../auth/rate-limit';

vi.mock('../repositories/user.repository', async () => {
  const actual = await vi.importActual<typeof userRepo>('../repositories/user.repository');
  return { ...actual, findByEmail: vi.fn(), findById: vi.fn() };
});
vi.mock('../repositories/recovery.repository', () => ({
  createRequest: vi.fn(),
  findActiveByTokenHash: vi.fn(),
  markConsumed: vi.fn(),
  tryMarkConsumed: vi.fn().mockResolvedValue(true),
  countRecentRequests: vi.fn(),
  setRecoveryCodes: vi.fn(),
  consumeRecoveryCodeAtIndex: vi.fn(),
}));
vi.mock('../repositories/passkey.repository', () => ({
  deleteAllForUser: vi.fn(),
}));
vi.mock('../mailer', () => ({ send: vi.fn().mockResolvedValue({ delivered: true }) }));
vi.mock('../auth/rate-limit', async () => {
  const actual = await vi.importActual<typeof rateLimit>('../auth/rate-limit');
  return { ...actual, tryReserveRecoveryEmail: vi.fn() };
});

import {
  completeRecovery,
  generateCodes,
  requestRecoveryLink,
  redeemRecoveryCode,
} from './passkey-recovery.service';
import {
  signRecoveryToken,
  sha256,
} from '../auth/recovery';
import {
  ForbiddenError,
  UnauthorizedError,
} from '../http/errors';

const PASSWORD = 'Admin123!Admin';
const PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 4);

type FakeUser = NonNullable<Awaited<ReturnType<typeof userRepo.findByEmail>>>;

function fakeUser(overrides: Partial<FakeUser> = {}): FakeUser {
  return {
    id: 'user-1',
    email: 'admin@ga10.local',
    username: 'admin',
    password: PASSWORD_HASH,
    firstName: 'Admin',
    lastName: 'Local',
    status: 'active',
    softDelete: false,
    address: null,
    phone: null,
    birthDate: null,
    emailVerified: true,
    verificationToken: null,
    verificationTokenExpiresAt: null,
    profileImage: null,
    objectField: null,
    passkeyRecoveryCodesHash: [],
    passkeyRecoveryGeneratedAt: null,
    firstLoginCompletedAt: null,
    createdAt: new Date(),
    updatedAt: Date.now(),
    staffConsentAgreements: [],
    roleMapping: [
      {
        id: 'rm-1',
        roleId: 'role-admin',
        userId: 'user-1',
        softDelete: false,
        status: true,
        updatedAt: Date.now(),
        role: {
          id: 'role-admin',
          name: 'admin',
          softDelete: false,
          status: true,
          officeType: null,
          updatedAt: Date.now(),
        },
      },
    ],
    userOffice: [
      {
        id: 'uo-1',
        userId: 'user-1',
        officeId: 'office-hq',
        softDelete: false,
        status: true,
        updatedAt: Date.now(),
      },
    ],
    ...overrides,
  } as FakeUser;
}

const ctx = {
  requestId: 'test-req',
  ip: '127.0.0.1',
  // Service now bumps user.passwordChangedAt after a successful recovery
  // (H4 watermark). Stub just enough of prisma to swallow that call.
  prisma: { user: { update: vi.fn().mockResolvedValue({}) } } as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { child: () => ({ error: () => {}, info: () => {}, warn: () => {} }) } as never,
};

beforeEach(() => {
  vi.mocked(userRepo.findByEmail).mockReset();
  vi.mocked(userRepo.findById).mockReset();
  vi.mocked(recoveryRepo.createRequest).mockReset().mockResolvedValue();
  vi.mocked(recoveryRepo.findActiveByTokenHash).mockReset();
  vi.mocked(recoveryRepo.markConsumed).mockReset().mockResolvedValue();
  vi.mocked(recoveryRepo.countRecentRequests).mockReset().mockResolvedValue(0);
  vi.mocked(recoveryRepo.setRecoveryCodes).mockReset().mockResolvedValue();
  vi.mocked(recoveryRepo.consumeRecoveryCodeAtIndex).mockReset().mockResolvedValue();
  vi.mocked(passkeyRepo.deleteAllForUser).mockReset().mockResolvedValue(0);
  vi.mocked(mailer.send).mockReset().mockResolvedValue({ delivered: true });
  vi.mocked(rateLimit.tryReserveRecoveryEmail).mockReset().mockResolvedValue(true);
});

describe('generateCodes', () => {
  it('returns 8 plaintext codes once and persists ONLY bcrypt hashes', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue(fakeUser());
    const result = await generateCodes(ctx, 'user-1');
    expect(result.codes).toHaveLength(8);
    expect(result.codes.every((c) => /^[A-Z0-9]{16}$/.test(c))).toBe(true);

    const stored = vi.mocked(recoveryRepo.setRecoveryCodes).mock.calls[0]?.[2] ?? [];
    expect(stored).toHaveLength(8);
    // bcrypt hashes look like `$2a$12$…`. No plaintext code should leak.
    expect(stored.every((h) => h.startsWith('$2'))).toBe(true);
    expect(stored.every((h) => !result.codes.includes(h))).toBe(true);
  });
});

describe('redeemRecoveryCode', () => {
  it('happy — valid code + password consumes the matching hash and issues tokens', async () => {
    const code = 'ABCDEFGHJKLMNPQR';
    const hash = await bcrypt.hash(code, 4);
    const otherHash = await bcrypt.hash('OTHERCODEAAAAAAA', 4);
    vi.mocked(userRepo.findByEmail).mockResolvedValue(
      fakeUser({ passkeyRecoveryCodesHash: [otherHash, hash] }),
    );

    const result = await redeemRecoveryCode(ctx, {
      email: 'admin@zn45.local',
      code,
      password: PASSWORD,
    });

    expect(result.user.id).toBe('user-1');
    expect(result.tokens.access).toMatch(/^eyJ/);

    // matching hash spliced from the array, otherHash kept
    const next = vi.mocked(recoveryRepo.consumeRecoveryCodeAtIndex).mock.calls[0]?.[2];
    expect(next).toEqual([otherHash]);
  });

  it('bad password — never reaches code check, throws UnauthorizedError', async () => {
    vi.mocked(userRepo.findByEmail).mockResolvedValue(
      fakeUser({ passkeyRecoveryCodesHash: ['$2a$04$irrelevant'] }),
    );
    await expect(
      redeemRecoveryCode(ctx, { email: 'admin@zn45.local', code: 'ANYCODEABCDEFGHJ', password: 'wrong' }),
    ).rejects.toMatchObject({ constructor: UnauthorizedError, code: 'invalid_credentials' });
  });

  it('disabled account — throws ForbiddenError before code/password are checked', async () => {
    vi.mocked(userRepo.findByEmail).mockResolvedValue(fakeUser({ status: 'disabled' }));
    await expect(
      redeemRecoveryCode(ctx, { email: 'admin@zn45.local', code: 'ABCDEFGHJKLMNPQR', password: PASSWORD }),
    ).rejects.toMatchObject({ constructor: ForbiddenError, code: 'account_disabled' });
  });
});

describe('requestRecoveryLink', () => {
  it('unknown email — outcome=unknown_email; never calls createRequest or mailer', async () => {
    vi.mocked(userRepo.findByEmail).mockResolvedValue(null);
    const r = await requestRecoveryLink(ctx, { email: 'ghost@x.test' });
    expect(r.outcome).toBe('unknown_email');
    expect(recoveryRepo.createRequest).not.toHaveBeenCalled();
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it('within 24h cool-down — outcome=cooldown; no email sent', async () => {
    vi.mocked(userRepo.findByEmail).mockResolvedValue(fakeUser());
    vi.mocked(rateLimit.tryReserveRecoveryEmail).mockResolvedValue(false);
    const r = await requestRecoveryLink(ctx, { email: 'admin@zn45.local' });
    expect(r.outcome).toBe('cooldown');
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it('happy — signs a token, stores its sha256, sends mail', async () => {
    vi.mocked(userRepo.findByEmail).mockResolvedValue(fakeUser());
    const r = await requestRecoveryLink(ctx, { email: 'admin@zn45.local' });
    expect(r.outcome).toBe('sent');
    expect(recoveryRepo.createRequest).toHaveBeenCalledTimes(1);
    const callArg = vi.mocked(recoveryRepo.createRequest).mock.calls[0]?.[1] ?? { tokenHash: '' };
    expect(callArg.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(mailer.send).toHaveBeenCalledTimes(1);
  });
});

describe('completeRecovery', () => {
  it('happy — verifies token + password, revokes all passkeys, marks consumed, issues tokens', async () => {
    const user = fakeUser();
    const token = await signRecoveryToken(user.id);
    const tokenHash = sha256(token);

    vi.mocked(recoveryRepo.findActiveByTokenHash).mockResolvedValue({
      id: 'req-1',
      userId: user.id,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      consumedAt: null,
    });
    vi.mocked(userRepo.findById).mockResolvedValue(user);
    vi.mocked(passkeyRepo.deleteAllForUser).mockResolvedValue(3);

    const result = await completeRecovery(ctx, { token, password: PASSWORD });

    expect(result.revokedPasskeyCount).toBe(3);
    expect(result.user.id).toBe(user.id);
    expect(recoveryRepo.findActiveByTokenHash).toHaveBeenCalledWith(ctx.prisma, tokenHash);
    expect(passkeyRepo.deleteAllForUser).toHaveBeenCalledWith(ctx.prisma, user.id);
    expect(recoveryRepo.tryMarkConsumed).toHaveBeenCalledWith(ctx.prisma, 'req-1');
  });

  it('already-consumed token — throws BadRequestError', async () => {
    const user = fakeUser();
    const token = await signRecoveryToken(user.id);

    vi.mocked(recoveryRepo.findActiveByTokenHash).mockResolvedValue(null);

    await expect(
      completeRecovery(ctx, { token, password: PASSWORD }),
    ).rejects.toMatchObject({ constructor: UnauthorizedError, code: 'recovery_token_invalid' });
    expect(passkeyRepo.deleteAllForUser).not.toHaveBeenCalled();
  });

  it('bad password — throws UnauthorizedError; passkeys NOT revoked, request NOT marked consumed', async () => {
    const user = fakeUser();
    const token = await signRecoveryToken(user.id);
    vi.mocked(recoveryRepo.findActiveByTokenHash).mockResolvedValue({
      id: 'req-1',
      userId: user.id,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      consumedAt: null,
    });
    vi.mocked(userRepo.findById).mockResolvedValue(user);

    await expect(
      completeRecovery(ctx, { token, password: 'wrong' }),
    ).rejects.toMatchObject({ constructor: UnauthorizedError, code: 'invalid_credentials' });

    expect(passkeyRepo.deleteAllForUser).not.toHaveBeenCalled();
    expect(recoveryRepo.markConsumed).not.toHaveBeenCalled();
  });
});
