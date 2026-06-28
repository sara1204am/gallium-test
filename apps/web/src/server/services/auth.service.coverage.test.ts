/**
 * Coverage-gap tests for auth.service.ts. The existing test covers login
 * happy/invalid/disabled + refresh-expired. This file fills signup, me,
 * issueAccessForUser, the refresh happy + revoked + disabled paths, and the
 * absolute-vs-storage-key profile image branch.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as userRepo from '../repositories/user.repository';

vi.mock('../repositories/user.repository', async () => {
  const actual = await vi.importActual<typeof userRepo>('../repositories/user.repository');
  return {
    ...actual,
    findById: vi.fn(),
    existsByEmail: vi.fn(),
    createUser: vi.fn(),
  };
});

const isJtiRevoked = vi.fn();
const revokeJti = vi.fn();
vi.mock('../auth/revocation', () => ({
  isJtiRevoked: (...a: unknown[]) => isJtiRevoked(...a),
  revokeJti: (...a: unknown[]) => revokeJti(...a),
}));

const activeStaffAgreementExists = vi.fn();
vi.mock('../repositories/consent.repository', () => ({
  activeStaffAgreementExists: (...a: unknown[]) => activeStaffAgreementExists(...a),
}));

const presign = vi.fn();
vi.mock('../storage', () => ({ storage: { presign: (...a: unknown[]) => presign(...a) } }));

import { signup, me, issueAccessForUser, refresh } from './auth.service';
import { signRefreshToken } from '../auth/jwt';
import { ConflictError, ForbiddenError, UnauthorizedError } from '../http/errors';

type FakeUser = NonNullable<Awaited<ReturnType<typeof userRepo.findById>>>;

function fakeUser(overrides: Partial<FakeUser> = {}): FakeUser {
  return {
    id: 'user-1',
    email: 'admin@ga10.local',
    username: 'admin',
    password: 'hash',
    firstName: 'Admin',
    lastName: 'Local',
    status: 'active',
    softDelete: false,
    profileImage: null,
    firstLoginCompletedAt: null,
    staffConsentAcceptedAt: null,
    createdAt: new Date(),
    updatedAt: Date.now(),
    roleMapping: [
      {
        id: 'rm-1', roleId: 'role-viewer', userId: 'user-1', softDelete: false, status: true, updatedAt: Date.now(),
        role: { id: 'role-viewer', name: 'viewer', softDelete: false, status: true, officeType: null, updatedAt: Date.now() },
      },
    ],
    userOffice: [],
    ...overrides,
  } as unknown as FakeUser;
}

const prisma = {
  role: { findFirst: vi.fn() },
  role_mapping: { create: vi.fn() },
} as unknown as import('../http/context').RequestContext['prisma'];

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { child: () => ({ error: () => {}, info: () => {} }) } as never,
} as unknown as import('../http/context').RequestContext;

beforeEach(() => {
  vi.mocked(userRepo.findById).mockReset();
  vi.mocked(userRepo.existsByEmail).mockReset();
  vi.mocked(userRepo.createUser).mockReset();
  isJtiRevoked.mockReset().mockResolvedValue(false);
  revokeJti.mockReset().mockResolvedValue(undefined);
  activeStaffAgreementExists.mockReset().mockResolvedValue(false);
  presign.mockReset().mockResolvedValue('https://signed.test/key');
  vi.mocked(prisma.role.findFirst).mockReset();
  vi.mocked(prisma.role_mapping.create).mockReset();
});

// ─── signup ──────────────────────────────────────────────────────────────────────

describe('signup', () => {
  const input = { email: 'new@ga10.local', password: 'Admin123!Admin', firstName: 'New', lastName: 'User' };

  it('throws ConflictError when the email is taken', async () => {
    vi.mocked(userRepo.existsByEmail).mockResolvedValue(true);
    await expect(signup(ctx, input)).rejects.toMatchObject({
      constructor: ConflictError,
      code: 'email_taken',
    });
  });

  it('creates the user, maps the viewer role when present, and issues tokens', async () => {
    vi.mocked(userRepo.existsByEmail).mockResolvedValue(false);
    vi.mocked(userRepo.createUser).mockResolvedValue({ id: 'user-1' } as never);
    vi.mocked(prisma.role.findFirst).mockResolvedValue({ id: 'role-viewer' } as never);
    vi.mocked(userRepo.findById).mockResolvedValue(fakeUser());

    const res = await signup(ctx, input);
    expect(prisma.role_mapping.create).toHaveBeenCalledOnce();
    expect(res.user.roles).toEqual(['viewer']);
    expect(res.tokens.access).toMatch(/^eyJ/);
  });

  it('fails open (no role mapping) when the viewer role does not exist', async () => {
    vi.mocked(userRepo.existsByEmail).mockResolvedValue(false);
    vi.mocked(userRepo.createUser).mockResolvedValue({ id: 'user-1' } as never);
    vi.mocked(prisma.role.findFirst).mockResolvedValue(null as never);
    vi.mocked(userRepo.findById).mockResolvedValue(fakeUser());

    await signup(ctx, input);
    expect(prisma.role_mapping.create).not.toHaveBeenCalled();
  });

  it('throws when the user vanished right after creation', async () => {
    vi.mocked(userRepo.existsByEmail).mockResolvedValue(false);
    vi.mocked(userRepo.createUser).mockResolvedValue({ id: 'user-1' } as never);
    vi.mocked(prisma.role.findFirst).mockResolvedValue(null as never);
    vi.mocked(userRepo.findById).mockResolvedValue(null as never);

    await expect(signup(ctx, input)).rejects.toMatchObject({ code: 'signup_failed' });
  });
});

// ─── me ────────────────────────────────────────────────────────────────────────────

describe('me', () => {
  it('throws UnauthorizedError when the user is gone', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue(null as never);
    await expect(me(ctx, 'user-1')).rejects.toMatchObject({
      constructor: UnauthorizedError,
      code: 'user_not_found',
    });
  });

  it('flags staffConsentPending when an active agreement exists and is unaccepted', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue(fakeUser({ staffConsentAcceptedAt: null }));
    activeStaffAgreementExists.mockResolvedValue(true);
    expect((await me(ctx, 'user-1')).staffConsentPending).toBe(true);
  });

  it('does not flag pending consent when the user already accepted', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue(fakeUser({ staffConsentAcceptedAt: new Date() }));
    activeStaffAgreementExists.mockResolvedValue(true);
    const dto = await me(ctx, 'user-1');
    expect(dto.staffConsentPending).toBe(false);
    // accepted-at must short-circuit the agreement lookup.
    expect(activeStaffAgreementExists).not.toHaveBeenCalled();
  });

  it('returns an absolute profile image as-is (no presign)', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue(fakeUser({ profileImage: 'https://cdn.test/avatar.png' }));
    const dto = await me(ctx, 'user-1');
    expect(dto.profileImage).toBe('https://cdn.test/avatar.png');
    expect(presign).not.toHaveBeenCalled();
  });

  it('presigns a real storage key for the profile image', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue(fakeUser({ profileImage: 'avatars/u1.png' }));
    const dto = await me(ctx, 'user-1');
    expect(presign).toHaveBeenCalledWith('avatars/u1.png', 'get', 86400);
    expect(dto.profileImage).toBe('https://signed.test/key');
  });
});

// ─── issueAccessForUser ────────────────────────────────────────────────────────────

describe('issueAccessForUser', () => {
  it('mints a fresh access + csrf for an active user', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue(fakeUser());
    const res = await issueAccessForUser(ctx, 'user-1');
    expect(res.access).toMatch(/^eyJ/);
    expect(res.csrf).toMatch(/^[0-9a-f]{64}$/);
    expect(res.user.id).toBe('user-1');
  });

  it('throws when the user is gone', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue(null as never);
    await expect(issueAccessForUser(ctx, 'user-1')).rejects.toMatchObject({ code: 'refresh_invalid' });
  });

  it('throws account_disabled for a non-active user', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue(fakeUser({ status: 'disabled' }));
    await expect(issueAccessForUser(ctx, 'user-1')).rejects.toMatchObject({
      constructor: ForbiddenError,
      code: 'account_disabled',
    });
  });
});

// ─── refresh (happy + revoked + disabled) ──────────────────────────────────────────

describe('refresh', () => {
  it('rotates the token: issues new tokens and revokes the consumed jti', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue(fakeUser());
    const token = await signRefreshToken('user-1');
    const res = await refresh(ctx, token);
    expect(res.tokens.access).toMatch(/^eyJ/);
    expect(revokeJti).toHaveBeenCalledOnce();
  });

  it('rejects a revoked / already-consumed refresh token', async () => {
    isJtiRevoked.mockResolvedValue(true);
    const token = await signRefreshToken('user-1');
    await expect(refresh(ctx, token)).rejects.toMatchObject({ code: 'refresh_invalid' });
    expect(revokeJti).not.toHaveBeenCalled();
  });

  it('throws account_disabled when the user was disabled since login', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue(fakeUser({ status: 'disabled' }));
    const token = await signRefreshToken('user-1');
    await expect(refresh(ctx, token)).rejects.toMatchObject({
      constructor: ForbiddenError,
      code: 'account_disabled',
    });
  });
});
