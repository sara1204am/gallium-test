import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as userRepo from '../repositories/user.repository';
import * as resetRepo from '../repositories/password-reset.repository';
import * as mailer from '../mailer';

vi.mock('../repositories/user.repository', () => ({
  findByEmail: vi.fn(),
  findById: vi.fn(),
  extractAuthClaims: vi.fn(),
}));

vi.mock('../repositories/password-reset.repository', () => ({
  createResetToken: vi.fn(),
  findActiveByTokenHash: vi.fn(),
}));

vi.mock('../mailer', () => ({
  send: vi.fn(),
}));

vi.mock('../mailer/templates/password-reset', () => ({
  renderPasswordReset: vi.fn().mockReturnValue({ subject: 'Reset', html: '<p>reset</p>' }),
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
    hash: vi.fn().mockResolvedValue('hashed-pw'),
  },
}));

import { requestPasswordReset, resetPassword } from './password-reset.service';
import { BadRequestError } from '../http/errors';

const transactionMock = vi.fn();

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {
    $transaction: transactionMock,
    user: { update: vi.fn() },
    password_reset_token: { update: vi.fn() },
  } as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: undefined,
};

const fakeUser = {
  id: 'u1',
  email: 'a@b.com',
  firstName: 'Ana',
  lastName: 'G',
  username: null,
  status: 'active',
  password: 'hashed',
  firstLoginCompletedAt: null,
  staffConsentAgreements: [],
};

beforeEach(() => {
  vi.mocked(userRepo.findByEmail).mockReset();
  vi.mocked(userRepo.findById).mockReset();
  vi.mocked(userRepo.extractAuthClaims).mockReset();
  vi.mocked(resetRepo.createResetToken).mockReset();
  vi.mocked(resetRepo.findActiveByTokenHash).mockReset();
  vi.mocked(mailer.send).mockReset();
  transactionMock.mockReset();
});

describe('password-reset.service — requestPasswordReset', () => {
  it('resolves without error when email not found (no enumeration)', async () => {
    vi.mocked(userRepo.findByEmail).mockResolvedValue(null);
    await expect(requestPasswordReset(ctx, 'unknown@test.com')).resolves.toBeUndefined();
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it('sends reset email when user exists', async () => {
    vi.mocked(userRepo.findByEmail).mockResolvedValue(fakeUser as never);
    vi.mocked(resetRepo.createResetToken).mockResolvedValue(undefined as never);
    vi.mocked(mailer.send).mockResolvedValue(undefined as never);
    await expect(requestPasswordReset(ctx, 'a@b.com')).resolves.toBeUndefined();
    expect(mailer.send).toHaveBeenCalled();
  });
});

describe('password-reset.service — resetPassword', () => {
  it('throws BadRequestError when token not found or expired', async () => {
    vi.mocked(resetRepo.findActiveByTokenHash).mockResolvedValue(null);
    await expect(resetPassword(ctx, 'bad-token', 'NewPass123!')).rejects.toBeInstanceOf(BadRequestError);
  });

  it('throws BadRequestError when user not found or inactive', async () => {
    vi.mocked(resetRepo.findActiveByTokenHash).mockResolvedValue({ id: 'rt1', userId: 'u1' } as never);
    vi.mocked(userRepo.findById).mockResolvedValue({ ...fakeUser, status: 'inactive' } as never);
    await expect(resetPassword(ctx, 'tok', 'NewPass123!')).rejects.toBeInstanceOf(BadRequestError);
  });

  it('returns login result with tokens when token is valid', async () => {
    vi.mocked(resetRepo.findActiveByTokenHash).mockResolvedValue({ id: 'rt1', userId: 'u1' } as never);
    vi.mocked(userRepo.findById)
      .mockResolvedValueOnce(fakeUser as never) // initial user fetch
      .mockResolvedValueOnce(fakeUser as never); // re-fetch after update
    transactionMock.mockResolvedValue(undefined);
    vi.mocked(userRepo.extractAuthClaims).mockReturnValue({ roles: [], officeIds: [] } as never);
    const result = await resetPassword(ctx, 'valid-token', 'NewPass123!');
    expect(result.tokens.access).toBe('access-token');
    expect(result.tokens.refresh).toBe('refresh-token');
  });
});
