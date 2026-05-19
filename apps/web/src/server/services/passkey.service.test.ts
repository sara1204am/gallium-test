import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as passkeyAuth from '../auth/passkey';
import * as passkeyRepo from '../repositories/passkey.repository';
import * as userRepo from '../repositories/user.repository';
import * as authHelpers from './auth.service.helpers';

vi.mock('../auth/passkey', () => ({
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
  finishAuthentication: vi.fn(),
  finishRegistration: vi.fn(),
}));

vi.mock('../repositories/passkey.repository', () => ({
  consumeChallenge: vi.fn(),
  createCredential: vi.fn(),
  findById: vi.fn(),
  listForUser: vi.fn(),
  storeChallenge: vi.fn(),
  updateCounterAndUsage: vi.fn(),
}));

vi.mock('../repositories/user.repository', () => ({
  findByEmail: vi.fn(),
  findById: vi.fn(),
}));

vi.mock('./auth.service.helpers', () => ({
  signAccessTokensForUser: vi.fn(),
}));

import {
  startRegistrationForUser,
  finishRegistrationForUser,
  startAuthenticationForEmail,
  finishAuthenticationForEmail,
} from './passkey.service';
import { BadRequestError, UnauthorizedError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  // startAuthenticationForEmail hits prisma.passkey_challenge.deleteMany on the
  // unknown-email path (H5 timing-equalisation decoy write). Stub it so the
  // service can complete without a real Prisma client.
  prisma: { passkey_challenge: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) } } as never,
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
  password: null,
};

const fakeOptions = { challenge: 'chal123', rpId: 'localhost' };

beforeEach(() => {
  vi.mocked(userRepo.findById).mockReset();
  vi.mocked(userRepo.findByEmail).mockReset();
  vi.mocked(passkeyRepo.listForUser).mockReset();
  vi.mocked(passkeyRepo.storeChallenge).mockReset();
  vi.mocked(passkeyRepo.consumeChallenge).mockReset();
  vi.mocked(passkeyRepo.createCredential).mockReset();
  vi.mocked(passkeyRepo.findById).mockReset();
  vi.mocked(passkeyRepo.updateCounterAndUsage).mockReset();
  vi.mocked(passkeyAuth.startRegistration).mockReset();
  vi.mocked(passkeyAuth.finishRegistration).mockReset();
  vi.mocked(passkeyAuth.startAuthentication).mockReset();
  vi.mocked(passkeyAuth.finishAuthentication).mockReset();
  vi.mocked(authHelpers.signAccessTokensForUser).mockReset();
});

describe('passkey.service — registration', () => {
  it('startRegistrationForUser throws UnauthorizedError when user not found', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue(null);
    await expect(startRegistrationForUser(ctx, 'missing')).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('startRegistrationForUser returns options when user exists', async () => {
    vi.mocked(userRepo.findById).mockResolvedValue(fakeUser as never);
    vi.mocked(passkeyRepo.listForUser).mockResolvedValue([] as never);
    vi.mocked(passkeyAuth.startRegistration).mockResolvedValue(fakeOptions as never);
    vi.mocked(passkeyRepo.storeChallenge).mockResolvedValue(undefined);
    const result = await startRegistrationForUser(ctx, 'u1');
    expect(result.challenge).toBe('chal123');
  });

  it('finishRegistrationForUser throws BadRequestError when challenge expired', async () => {
    vi.mocked(passkeyRepo.consumeChallenge).mockResolvedValue(null);
    await expect(
      finishRegistrationForUser(ctx, 'u1', {} as never),
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  it('finishRegistrationForUser throws BadRequestError when verification fails', async () => {
    vi.mocked(passkeyRepo.consumeChallenge).mockResolvedValue('chal123');
    vi.mocked(passkeyAuth.finishRegistration).mockResolvedValue({ verified: false } as never);
    await expect(
      finishRegistrationForUser(ctx, 'u1', {} as never),
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  it('finishRegistrationForUser returns credentialId when verified', async () => {
    vi.mocked(passkeyRepo.consumeChallenge).mockResolvedValue('chal123');
    vi.mocked(passkeyAuth.finishRegistration).mockResolvedValue({
      verified: true,
      registrationInfo: {
        credential: { id: 'cred1', publicKey: new Uint8Array(), counter: 0, transports: [] },
        aaguid: 'aaguid',
        credentialDeviceType: 'singleDevice',
        credentialBackedUp: false,
      },
    } as never);
    vi.mocked(passkeyRepo.createCredential).mockResolvedValue(undefined);
    const result = await finishRegistrationForUser(ctx, 'u1', {} as never);
    expect(result.credentialId).toBe('cred1');
  });
});

describe('passkey.service — authentication', () => {
  it('startAuthenticationForEmail returns plausible options when user not found', async () => {
    vi.mocked(userRepo.findByEmail).mockResolvedValue(null);
    vi.mocked(passkeyAuth.startAuthentication).mockResolvedValue(fakeOptions as never);
    const result = await startAuthenticationForEmail(ctx, 'unknown@test.com');
    expect(result).toBeDefined();
  });

  it('finishAuthenticationForEmail throws UnauthorizedError when user not found', async () => {
    vi.mocked(userRepo.findByEmail).mockResolvedValue(null);
    await expect(
      finishAuthenticationForEmail(ctx, 'unknown@test.com', {} as never),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('finishAuthenticationForEmail throws UnauthorizedError when challenge expired', async () => {
    vi.mocked(userRepo.findByEmail).mockResolvedValue(fakeUser as never);
    vi.mocked(passkeyRepo.consumeChallenge).mockResolvedValue(null);
    await expect(
      finishAuthenticationForEmail(ctx, 'a@b.com', { id: 'cred1' } as never),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('finishAuthenticationForEmail throws UnauthorizedError when credential unknown', async () => {
    vi.mocked(userRepo.findByEmail).mockResolvedValue(fakeUser as never);
    vi.mocked(passkeyRepo.consumeChallenge).mockResolvedValue('chal123');
    vi.mocked(passkeyRepo.findById).mockResolvedValue(null);
    await expect(
      finishAuthenticationForEmail(ctx, 'a@b.com', { id: 'cred1' } as never),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('finishAuthenticationForEmail returns signed tokens when verified', async () => {
    vi.mocked(userRepo.findByEmail).mockResolvedValue(fakeUser as never);
    vi.mocked(passkeyRepo.consumeChallenge).mockResolvedValue('chal123');
    vi.mocked(passkeyRepo.findById).mockResolvedValue({ userId: 'u1', credential: {} } as never);
    vi.mocked(passkeyAuth.finishAuthentication).mockResolvedValue({
      verified: true,
      authenticationInfo: { newCounter: 1 },
    } as never);
    vi.mocked(passkeyRepo.updateCounterAndUsage).mockResolvedValue(true);
    vi.mocked(authHelpers.signAccessTokensForUser).mockResolvedValue({ tokens: { access: 'tok' } } as never);
    const result = await finishAuthenticationForEmail(ctx, 'a@b.com', { id: 'cred1' } as never);
    expect(result).toBeDefined();
  });
});
