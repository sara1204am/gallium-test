import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as userRepo from '../repositories/user.repository';
import * as invitationRepo from '../repositories/invitation.repository';
import * as adminUserRepo from '../repositories/admin-user.repository';
import * as mailer from '../mailer';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/user.repository', () => ({
  existsByEmail: vi.fn(),
  createUser: vi.fn(),
  findById: vi.fn(),
  extractAuthClaims: vi.fn(),
}));

vi.mock('../repositories/invitation.repository', () => ({
  createInvitation: vi.fn(),
  findActiveByTokenHash: vi.fn(),
  consumeInvitation: vi.fn(),
}));

vi.mock('../repositories/admin-user.repository', () => ({
  addRoleToUser: vi.fn(),
  addOfficeToUser: vi.fn(),
  listRoles: vi.fn(),
}));

vi.mock('../mailer', () => ({
  send: vi.fn(),
}));

vi.mock('../mailer/templates/invitation', () => ({
  renderInvitation: vi.fn().mockReturnValue({ subject: 'Invite', html: '<p>invite</p>' }),
}));

vi.mock('../env', () => ({
  env: { NEXT_PUBLIC_APP_URL: 'http://localhost:3000' },
}));

vi.mock('../auth/jwt', () => ({
  signAccessToken: vi.fn().mockResolvedValue('access-token'),
  signRefreshToken: vi.fn().mockResolvedValue('refresh-token'),
}));

vi.mock('../auth/cookies', () => ({
  generateCsrfToken: vi.fn().mockReturnValue('csrf-token'),
}));

vi.mock('bcryptjs', () => ({
  default: {
    hash: vi.fn().mockResolvedValue('hashed-password'),
    compare: vi.fn(),
  },
}));

import { sendInvitationService, acceptInvitationService } from './invite.service';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../http/errors';

const loggerMock = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) };

const transactionMock = vi.fn();

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: { $transaction: transactionMock } as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: loggerMock as never,
  user: { id: 'admin1', email: 'admin@test.com', roles: ['admin'], officeIds: [] },
};

const fakeInvitation = {
  id: 'inv1',
  email: 'new@test.com',
  tokenHash: 'hash',
  expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
  roleId: null,
  officeId: null,
};

const fakeUser = {
  id: 'u1',
  email: 'new@test.com',
  firstName: 'New',
  lastName: 'User',
  password: null,
  status: 'active',
  firstLoginCompletedAt: null,
  staffConsentAgreements: [],
  username: null,
};

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  vi.mocked(userRepo.existsByEmail).mockReset();
  vi.mocked(userRepo.createUser).mockReset();
  vi.mocked(userRepo.findById).mockReset();
  vi.mocked(userRepo.extractAuthClaims).mockReset();
  vi.mocked(invitationRepo.createInvitation).mockReset();
  vi.mocked(invitationRepo.findActiveByTokenHash).mockReset();
  vi.mocked(invitationRepo.consumeInvitation).mockReset();
  vi.mocked(adminUserRepo.listRoles).mockReset();
  vi.mocked(mailer.send).mockReset();
  transactionMock.mockReset();
});

describe('invite.service — sendInvitation', () => {
  it('throws ForbiddenError when caller lacks admin', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(sendInvitationService(ctx, { email: 'x@x.com' })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ConflictError when email already registered', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(userRepo.existsByEmail).mockResolvedValue(true);
    await expect(sendInvitationService(ctx, { email: 'existing@test.com' })).rejects.toBeInstanceOf(ConflictError);
  });

  it('throws NotFoundError when roleId does not exist', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(userRepo.existsByEmail).mockResolvedValue(false);
    vi.mocked(adminUserRepo.listRoles).mockResolvedValue([{ id: 'r1', name: 'admin' }] as never);
    await expect(
      sendInvitationService(ctx, { email: 'new@test.com', roleId: 'nonexistent' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('sends invitation email when all valid', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(userRepo.existsByEmail).mockResolvedValue(false);
    vi.mocked(invitationRepo.createInvitation).mockResolvedValue(undefined as never);
    vi.mocked(userRepo.findById).mockResolvedValue(null);
    vi.mocked(mailer.send).mockResolvedValue(undefined as never);
    await expect(sendInvitationService(ctx, { email: 'new@test.com' })).resolves.toBeUndefined();
    expect(mailer.send).toHaveBeenCalled();
  });
});

describe('invite.service — acceptInvitation', () => {
  it('throws BadRequestError when invitation not found or expired', async () => {
    vi.mocked(invitationRepo.findActiveByTokenHash).mockResolvedValue(null);
    await expect(
      acceptInvitationService(ctx, { token: 'bad', firstName: 'A', lastName: 'B', password: 'pass' }),
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  it('throws ConflictError when email already registered', async () => {
    vi.mocked(invitationRepo.findActiveByTokenHash).mockResolvedValue(fakeInvitation as never);
    vi.mocked(userRepo.existsByEmail).mockResolvedValue(true);
    await expect(
      acceptInvitationService(ctx, { token: 'tok', firstName: 'A', lastName: 'B', password: 'pass' }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('creates user and returns login result when valid', async () => {
    vi.mocked(invitationRepo.findActiveByTokenHash).mockResolvedValue(fakeInvitation as never);
    vi.mocked(userRepo.existsByEmail).mockResolvedValue(false);
    transactionMock.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ $transaction: vi.fn() }),
    );
    vi.mocked(userRepo.createUser).mockResolvedValue({ ...fakeUser, id: 'new1' } as never);
    vi.mocked(invitationRepo.consumeInvitation).mockResolvedValue(undefined as never);
    vi.mocked(userRepo.findById).mockResolvedValue(fakeUser as never);
    vi.mocked(userRepo.extractAuthClaims).mockReturnValue({ roles: [], officeIds: [] } as never);
    const result = await acceptInvitationService(ctx, {
      token: 'tok',
      firstName: 'New',
      lastName: 'User',
      password: 'Secure123!',
    });
    expect(result.tokens.access).toBe('access-token');
  });
});
