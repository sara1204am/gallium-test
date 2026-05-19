import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as userRepo from '../repositories/user.repository';
import * as userConfigRepo from '../repositories/user-configuration.repository';

vi.mock('../repositories/user.repository', () => ({
  findById: vi.fn(),
}));

vi.mock('../repositories/user-configuration.repository', () => ({
  setPreference: vi.fn(),
}));

vi.mock('bcryptjs', () => ({
  default: {
    compare: vi.fn(),
    hash: vi.fn().mockResolvedValue('new-hashed-pw'),
  },
}));

import {
  updateProfile,
  changePassword,
  setUserPreference,
  completeWelcome,
  acceptStaffConsent,
} from './user-profile.service';
import { BadRequestError, UnauthorizedError } from '../http/errors';
import bcrypt from 'bcryptjs';

const userUpdateMock = vi.fn();
const staffConsentCreateMock = vi.fn();

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {
    user: { update: userUpdateMock },
    staff_consent_agreement: { create: staffConsentCreateMock },
  } as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['user'], officeIds: [] },
};

const fakeUser = {
  id: 'u1',
  email: 'a@b.com',
  firstName: 'Ana',
  lastName: 'G',
  status: 'active',
  password: 'hashed-pw',
};

beforeEach(() => {
  vi.mocked(userRepo.findById).mockReset();
  vi.mocked(userConfigRepo.setPreference).mockReset();
  userUpdateMock.mockReset();
  staffConsentCreateMock.mockReset();
  vi.mocked(bcrypt.compare).mockReset();
  vi.mocked(bcrypt.hash).mockReset().mockResolvedValue('new-hashed-pw' as never);
});

describe('user-profile.service — updateProfile', () => {
  it('updates user fields', async () => {
    userUpdateMock.mockResolvedValue(undefined);
    await expect(updateProfile(ctx, 'u1', { firstName: 'Ana', lastName: 'G' })).resolves.toBeUndefined();
    expect(userUpdateMock).toHaveBeenCalled();
  });
});

describe('user-profile.service — changePassword', () => {
  it('throws UnauthorizedError when user not found', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue(null);
    await expect(changePassword(ctx, 'u1', 'old', 'new')).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('throws BadRequestError when user has no password set', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue({ ...fakeUser, password: null } as never);
    await expect(changePassword(ctx, 'u1', 'old', 'new')).rejects.toBeInstanceOf(BadRequestError);
  });

  it('throws BadRequestError when current password is wrong', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue(fakeUser as never);
    vi.mocked(bcrypt.compare).mockResolvedValue(false as never);
    await expect(changePassword(ctx, 'u1', 'wrong', 'new')).rejects.toBeInstanceOf(BadRequestError);
  });

  it('updates password when current password matches', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue(fakeUser as never);
    vi.mocked(bcrypt.compare).mockResolvedValue(true as never);
    userUpdateMock.mockResolvedValue(undefined);
    await expect(changePassword(ctx, 'u1', 'old', 'NewPass123!')).resolves.toBeUndefined();
    expect(userUpdateMock).toHaveBeenCalled();
  });
});

describe('user-profile.service — preferences / welcome / consent', () => {
  it('setUserPreference saves preference', async () => {
    vi.mocked(userConfigRepo.setPreference).mockResolvedValue(undefined as never);
    await expect(setUserPreference(ctx, 'u1', 'language', 'es')).resolves.toBeUndefined();
    expect(userConfigRepo.setPreference).toHaveBeenCalledWith(
      expect.any(Object), 'u1', 'preference', 'language', 'es',
    );
  });

  it('completeWelcome updates firstLoginCompletedAt', async () => {
    userUpdateMock.mockResolvedValue(undefined);
    await expect(completeWelcome(ctx, 'u1')).resolves.toBeUndefined();
    expect(userUpdateMock).toHaveBeenCalled();
  });

  it('acceptStaffConsent creates consent record', async () => {
    staffConsentCreateMock.mockResolvedValue(undefined);
    await expect(acceptStaffConsent(ctx, 'u1', '1.0')).resolves.toBeUndefined();
    expect(staffConsentCreateMock).toHaveBeenCalledWith({
      data: { userId: 'u1', version: '1.0', ipAddress: '127.0.0.1' },
    });
  });
});
