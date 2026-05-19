// Unit tests for the portal magic-link + OTP flow. Mocks the repo, mailer,
// SMS, and rate-limit modules so each test isolates the service logic.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import * as repo from '../repositories/person-account.repository';
import * as sms from './sms.service';
import * as mailer from '../mailer';
import * as rateLimit from '../auth/rate-limit';
import { UnauthorizedError, ConflictError } from '../http/errors';

vi.mock('../repositories/person-account.repository', () => ({
  findActiveByEmail: vi.fn(),
  findById: vi.fn(),
  findByBeneficiaryId: vi.fn(),
  create: vi.fn(),
  setStatus: vi.fn(),
  markLogin: vi.fn(),
  createMagicLink: vi.fn(),
  findUnconsumedMagicLink: vi.fn(),
  consumeMagicLink: vi.fn(),
  createOtp: vi.fn(),
  findActiveOtp: vi.fn(),
  incrementOtpAttempts: vi.fn(),
  consumeOtp: vi.fn(),
  listForAdmin: vi.fn(),
}));
vi.mock('./sms.service', () => ({ sendSms: vi.fn() }));
vi.mock('../mailer', () => ({ send: vi.fn() }));
vi.mock('../auth/rate-limit', async () => {
  const actual = await vi.importActual<typeof rateLimit>('../auth/rate-limit');
  return {
    ...actual,
    checkPortalMagicLinkRate: vi.fn(),
    checkPortalOtpSendRate: vi.fn(),
  };
});

beforeEach(() => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-must-be-32-chars-or-longer-aaa';
});

import {
  requestMagicLink,
  verifyMagicLink,
  sendOtp,
  verifyOtp,
} from './person-account.service';

const account = {
  id: 'pa-1',
  beneficiaryId: 'b-1',
  email: 'jane@example.com',
  phone: '+34600123456',
  status: 'active' as const,
  lastLoginAt: null,
  passwordChangedAt: null,
  createdAt: new Date(),
};

const ctx = {
  requestId: 'test-req',
  ip: '127.0.0.1',
  prisma: {
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) =>
      fn({
        person_account_magic_link: { update: vi.fn() },
        person_account: { update: vi.fn() },
      }),
    ),
  } as never,
  prismaReplica: null as never,
  redis: {} as never,
  qc: {} as never,
  logger: {
    child: () => ({ error: () => {}, info: () => {}, warn: () => {} }),
  } as never,
};

function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

beforeEach(() => {
  vi.mocked(repo.findActiveByEmail).mockReset();
  vi.mocked(repo.findById).mockReset();
  vi.mocked(repo.createMagicLink).mockReset().mockResolvedValue({ id: 'ml-1' });
  vi.mocked(repo.findUnconsumedMagicLink).mockReset();
  vi.mocked(repo.createOtp).mockReset().mockResolvedValue({ id: 'o-1' });
  vi.mocked(repo.findActiveOtp).mockReset();
  vi.mocked(repo.incrementOtpAttempts).mockReset().mockResolvedValue({ attemptCount: 1 });
  vi.mocked(repo.consumeOtp).mockReset().mockResolvedValue();
  vi.mocked(repo.markLogin).mockReset().mockResolvedValue({ id: 'pa-1' });
  vi.mocked(sms.sendSms).mockReset().mockResolvedValue({ delivered: true });
  vi.mocked(mailer.send).mockReset().mockResolvedValue({ delivered: true });
  vi.mocked(rateLimit.checkPortalMagicLinkRate).mockReset().mockResolvedValue();
  vi.mocked(rateLimit.checkPortalOtpSendRate).mockReset().mockResolvedValue();
});

describe('requestMagicLink', () => {
  it('returns ok=true for unknown emails (no enumeration leak)', async () => {
    vi.mocked(repo.findActiveByEmail).mockResolvedValue(null);
    const result = await requestMagicLink(ctx, { email: 'unknown@example.com', ip: '1.1.1.1' });
    expect(result).toEqual({ ok: true });
    expect(repo.createMagicLink).not.toHaveBeenCalled();
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it('returns ok=true for suspended accounts (no leak via status)', async () => {
    vi.mocked(repo.findActiveByEmail).mockResolvedValue({ ...account, status: 'suspended' });
    const result = await requestMagicLink(ctx, { email: account.email, ip: '1.1.1.1' });
    expect(result).toEqual({ ok: true });
    expect(repo.createMagicLink).not.toHaveBeenCalled();
  });

  it('emails the user and stores ONLY the token hash', async () => {
    vi.mocked(repo.findActiveByEmail).mockResolvedValue(account);
    await requestMagicLink(ctx, { email: account.email, ip: '1.1.1.1' });
    expect(mailer.send).toHaveBeenCalled();
    const call = vi.mocked(repo.createMagicLink).mock.calls[0]?.[1];
    expect(call?.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    // The plaintext token must never reach the DB column directly — only its
    // SHA-256 digest. We assert by length / charset above; the in-mail link
    // is the only place the plaintext ever exists.
    const mailArgs = vi.mocked(mailer.send).mock.calls[0]?.[0];
    const linkMatch = mailArgs?.text.match(/token=([a-f0-9]+)/);
    expect(linkMatch).not.toBeNull();
    expect(sha256Hex(linkMatch![1]!)).toBe(call?.tokenHash);
  });
});

describe('verifyMagicLink', () => {
  it('rejects unknown / expired tokens', async () => {
    vi.mocked(repo.findUnconsumedMagicLink).mockResolvedValue(null);
    await expect(
      verifyMagicLink(ctx, { token: 'a'.repeat(64) }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('issues a portal access + csrf token pair on success', async () => {
    vi.mocked(repo.findUnconsumedMagicLink).mockResolvedValue({
      id: 'ml-1',
      personAccountId: 'pa-1',
      expiresAt: new Date(Date.now() + 60_000),
    });
    vi.mocked(repo.findById).mockResolvedValue(account);
    const result = await verifyMagicLink(ctx, { token: 'a'.repeat(64) });
    expect(result.tokens.access.length).toBeGreaterThan(20);
    expect(result.tokens.csrf.length).toBeGreaterThan(20);
    expect(result.account.otpVerifiedAt).toBe(0);
  });
});

describe('sendOtp', () => {
  it('rejects accounts without a phone number', async () => {
    vi.mocked(repo.findById).mockResolvedValue({ ...account, phone: null });
    await expect(sendOtp(ctx, account.id)).rejects.toBeInstanceOf(ConflictError);
  });

  it('stores ONLY the code hash and sends a 6-digit SMS', async () => {
    vi.mocked(repo.findById).mockResolvedValue(account);
    await sendOtp(ctx, account.id);
    const stored = vi.mocked(repo.createOtp).mock.calls[0]?.[1];
    expect(stored?.codeHash).toMatch(/^[a-f0-9]{64}$/);
    const sentBody = vi.mocked(sms.sendSms).mock.calls[0]?.[0].body ?? '';
    const codeMatch = sentBody.match(/\b(\d{6})\b/);
    expect(codeMatch).not.toBeNull();
    expect(sha256Hex(codeMatch![1]!)).toBe(stored?.codeHash);
  });
});

describe('verifyOtp', () => {
  it('rejects + increments attempts on wrong code', async () => {
    vi.mocked(repo.findActiveOtp).mockResolvedValue({
      id: 'o-1',
      codeHash: sha256Hex('111111'),
      attemptCount: 0,
      destination: account.phone!,
      channel: 'sms',
      expiresAt: new Date(Date.now() + 60_000),
    });
    await expect(
      verifyOtp(ctx, account.id, { code: '222222' }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    expect(repo.incrementOtpAttempts).toHaveBeenCalled();
    expect(repo.consumeOtp).not.toHaveBeenCalled();
  });

  it('locks out after MAX_ATTEMPTS reached', async () => {
    vi.mocked(repo.findActiveOtp).mockResolvedValue({
      id: 'o-1',
      codeHash: sha256Hex('111111'),
      attemptCount: 5,
      destination: account.phone!,
      channel: 'sms',
      expiresAt: new Date(Date.now() + 60_000),
    });
    await expect(
      verifyOtp(ctx, account.id, { code: '111111' }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    expect(repo.consumeOtp).toHaveBeenCalled();
  });

  it('issues new tokens with otpVerifiedAt > 0 on success', async () => {
    vi.mocked(repo.findActiveOtp).mockResolvedValue({
      id: 'o-1',
      codeHash: sha256Hex('123456'),
      attemptCount: 0,
      destination: account.phone!,
      channel: 'sms',
      expiresAt: new Date(Date.now() + 60_000),
    });
    vi.mocked(repo.findById).mockResolvedValue(account);
    const result = await verifyOtp(ctx, account.id, { code: '123456' });
    expect(result.otpVerifiedAt).toBeGreaterThan(0);
    expect(result.tokens.access.length).toBeGreaterThan(20);
    expect(repo.consumeOtp).toHaveBeenCalled();
    expect(repo.markLogin).toHaveBeenCalled();
  });
});
