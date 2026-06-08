// 5 fixtures per KICKOFF_RUNBOOK Day 3:
//   1. happy login
//   2. invalid_credentials (password mismatch)
//   3. account_disabled (status != 'active')
//   4. token_expired (refresh with expired JWT)
//   5. csrf_mismatch (CSRF check on a mutation request)
import { beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import { SignJWT } from 'jose';
import * as userRepo from '../repositories/user.repository';

// Mock the user repository at the module boundary — services see fake users
// without touching Prisma. `extractAuthClaims` is a pure helper; preserve it.
vi.mock('../repositories/user.repository', async () => {
  const actual = await vi.importActual<typeof userRepo>('../repositories/user.repository');
  return {
    ...actual,
    findByEmail: vi.fn(),
    findById: vi.fn(),
  };
});

// Import after mocks are in place (vi.mock is hoisted, so this is safe).
import { login, refresh } from './auth.service';
import { ForbiddenError, UnauthorizedError } from '../http/errors';
import { verifyCsrf } from '../auth/csrf';

const PASSWORD = 'Admin123!Admin';
const PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 4); // low cost for test speed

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
  requestId: 'test-req-1',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { child: () => ({ error: () => {}, info: () => {} }) } as never,
};

beforeEach(() => {
  vi.mocked(userRepo.findByEmail).mockReset();
  vi.mocked(userRepo.findById).mockReset();
});

describe('auth.service', () => {
  describe('login', () => {
    it('happy path — issues access + refresh + csrf tokens for an active user', async () => {
      vi.mocked(userRepo.findByEmail).mockResolvedValue(fakeUser());

      const result = await login(ctx, { email: 'admin@ga10.local', password: PASSWORD });

      expect(result.user.email).toBe('admin@ga10.local');
      expect(result.user.roles).toEqual(['admin']);
      expect(result.user.officeIds).toEqual(['office-hq']);
      expect(result.tokens.access).toMatch(/^eyJ/); // JWS compact = header.payload.sig
      expect(result.tokens.refresh).toMatch(/^eyJ/);
      expect(result.tokens.csrf).toMatch(/^[0-9a-f]{64}$/);
    });

    it('invalid_credentials — wrong password throws UnauthorizedError', async () => {
      vi.mocked(userRepo.findByEmail).mockResolvedValue(fakeUser());

      await expect(
        login(ctx, { email: 'admin@ga10.local', password: 'wrong' }),
      ).rejects.toMatchObject({
        constructor: UnauthorizedError,
        code: 'invalid_credentials',
      });
    });

    it('account_disabled — non-active status throws ForbiddenError', async () => {
      vi.mocked(userRepo.findByEmail).mockResolvedValue(fakeUser({ status: 'disabled' }));

      await expect(
        login(ctx, { email: 'admin@ga10.local', password: PASSWORD }),
      ).rejects.toMatchObject({
        constructor: ForbiddenError,
        code: 'account_disabled',
      });
    });
  });

  describe('refresh', () => {
    it('token_expired — expired refresh JWT throws UnauthorizedError("refresh_expired")', async () => {
      // Hand-craft an already-expired JWT directly via jose so the test
      // doesn't have to wait on the env-configured TTL.
      // biome-ignore lint/style/noNonNullAssertion: JWT_SECRET is always set in test environment
      const secret = new TextEncoder().encode(process.env.JWT_SECRET!);
      const past = Math.floor(Date.now() / 1000) - 10;
      const expiredJwt = await new SignJWT({ typ: 'refresh' })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject('user-1')
        .setIssuedAt(past - 60)
        .setExpirationTime(past)
        .sign(secret);

      await expect(refresh(ctx, expiredJwt)).rejects.toMatchObject({
        constructor: UnauthorizedError,
        code: 'refresh_expired',
      });
    });
  });
});

describe('csrf.verifyCsrf', () => {
  it('csrf_mismatch — cookie ≠ X-CSRF-Token throws ForbiddenError', () => {
    const req = new Request('https://example.test/api/auth/refresh', {
      method: 'POST',
      headers: {
        cookie: 'ga10_csrf=cookie-value',
        'x-csrf-token': 'header-value',
      },
    });

    expect(() => verifyCsrf(req)).toThrow(
      expect.objectContaining({ code: 'csrf_mismatch' }),
    );
  });

  it('csrf happy — equal cookie + header passes', () => {
    const req = new Request('https://example.test/api/auth/refresh', {
      method: 'POST',
      headers: {
        cookie: 'ga10_csrf=same',
        'x-csrf-token': 'same',
      },
    });

    expect(() => verifyCsrf(req)).not.toThrow();
  });
});
