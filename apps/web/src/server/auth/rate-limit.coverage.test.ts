// Coverage gaps for rate-limit.ts. The existing __tests__/rate-limit.test.ts
// covers recordLoginFailure / consumeAuthFailureBucket / AUTH_BUCKETS; this
// file exercises the many `check*Rate` guards (login throughput + lockout
// pre-checks, reauth, recovery, signup, forgot-password, AI, portal v2,
// library + quicklink) and the fail-open `tryReserveRecoveryEmail`.
//
// Boundary mocks: redis (no socket) and rate-limiter-flexible. Every
// `new RateLimiterRedis(...)` returns a distinct instance registered by its
// keyPrefix, so a test can stub the exact bucket a guard touches.

import { beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeLimiter {
  consume: ReturnType<typeof vi.fn>;
  get: ReturnType<typeof vi.fn>;
  delete: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
}

const { byPrefix } = vi.hoisted(() => ({ byPrefix: new Map<string, FakeLimiter>() }));

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('rate-limiter-flexible', () => ({
  RateLimiterRedis: vi.fn().mockImplementation((opts: { keyPrefix: string }) => {
    const limiter: FakeLimiter = {
      consume: vi.fn().mockResolvedValue(undefined),
      get: vi.fn().mockResolvedValue(null),
      delete: vi.fn().mockResolvedValue(undefined),
      set: vi.fn().mockResolvedValue(undefined),
    };
    byPrefix.set(opts.keyPrefix, limiter);
    return limiter;
  }),
}));

import {
  checkLoginRate,
  checkReauthRate,
  recordReauthFailure,
  resetReauthFailures,
  resetLoginFailures,
  checkRecoveryIpRate,
  checkSignupRate,
  checkForgotPasswordRate,
  checkAiUserRate,
  tryReserveRecoveryEmail,
  checkPortalMagicLinkRate,
  checkPortalOtpSendRate,
  checkLibraryUploadRate,
  checkReportDownloadRate,
  checkPortalSignupRate,
  checkPortalLoginRate,
  checkPortalForgotPasswordRate,
  checkPortalResendVerificationRate,
  checkPortalVerifyEmailRate,
  checkPortalResetPasswordRate,
  checkPortalChangePasswordRate,
  checkPortalInvitedSignupRate,
  checkPortalAssistantRate,
  checkQuickLinkRate,
} from './rate-limit';
import { RateLimitError } from '../http/errors';

const lim = (prefix: string): FakeLimiter => {
  const l = byPrefix.get(prefix);
  if (!l) throw new Error(`no limiter for ${prefix}`);
  return l;
};

/** A rate-limiter-flexible rejection (has msBeforeNext). */
const rejection = (msBeforeNext = 30_000) => ({ msBeforeNext, remainingPoints: 0 });

beforeEach(() => {
  for (const l of byPrefix.values()) {
    l.consume.mockReset().mockResolvedValue(undefined);
    l.get.mockReset().mockResolvedValue(null);
    l.delete.mockReset().mockResolvedValue(undefined);
    l.set.mockReset().mockResolvedValue(undefined);
  }
});

// ─── login throughput + lockout pre-check ─────────────────────────────────────

describe('checkLoginRate', () => {
  it('passes when the IP bucket has budget and no email lockout is set', async () => {
    await expect(checkLoginRate('1.2.3.4')).resolves.toBeUndefined();
    expect(lim('rl:login:ip').consume).toHaveBeenCalledWith('1.2.3.4');
  });

  it('throws RateLimitError when the per-IP throughput bucket is exhausted', async () => {
    lim('rl:login:ip').consume.mockRejectedValue(rejection(60_000));
    await expect(checkLoginRate('1.2.3.4')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('re-throws a non-limiter error (Redis outage) on the IP bucket', async () => {
    lim('rl:login:ip').consume.mockRejectedValue(new Error('redis down'));
    await expect(checkLoginRate('1.2.3.4')).rejects.toThrow(/redis down/);
  });

  it('throws when the (email,ip) lockout bucket has no remaining points', async () => {
    lim('rl:login:fail-email-ip').get.mockResolvedValue({ remainingPoints: 0, msBeforeNext: 5000 });
    await expect(checkLoginRate('1.2.3.4', 'A@B.com')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('throws when the global per-email lockout bucket has no remaining points', async () => {
    lim('rl:login:fail-email-ip').get.mockResolvedValue({ remainingPoints: 3, msBeforeNext: 0 });
    lim('rl:login:fail-email-global').get.mockResolvedValue({ remainingPoints: 0, msBeforeNext: 9000 });
    await expect(checkLoginRate('1.2.3.4', 'a@b.com')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('passes when both lockout buckets still have budget', async () => {
    lim('rl:login:fail-email-ip').get.mockResolvedValue({ remainingPoints: 5, msBeforeNext: 0 });
    lim('rl:login:fail-email-global').get.mockResolvedValue({ remainingPoints: 40, msBeforeNext: 0 });
    await expect(checkLoginRate('1.2.3.4', 'a@b.com')).resolves.toBeUndefined();
  });
});

describe('resetLoginFailures', () => {
  it('deletes both the (email,ip) and global email keys', async () => {
    await resetLoginFailures('A@B.com', '1.2.3.4');
    expect(lim('rl:login:fail-email-ip').delete).toHaveBeenCalledWith('a@b.com|1.2.3.4');
    expect(lim('rl:login:fail-email-global').delete).toHaveBeenCalledWith('a@b.com');
  });
});

// ─── reauth (step-up) ─────────────────────────────────────────────────────────

describe('reauth guards', () => {
  it('checkReauthRate throws when the user is already locked out', async () => {
    lim('rl:reauth:user').get.mockResolvedValue({ remainingPoints: 0, msBeforeNext: 1000 });
    await expect(checkReauthRate('u1')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('checkReauthRate passes when budget remains (or no record)', async () => {
    await expect(checkReauthRate('u1')).resolves.toBeUndefined();
  });

  it('recordReauthFailure consumes a point on the reauth bucket', async () => {
    await recordReauthFailure('u1');
    expect(lim('rl:reauth:user').consume).toHaveBeenCalledWith('u1');
  });

  it('recordReauthFailure swallows an over-budget rejection (fail-open)', async () => {
    lim('rl:reauth:user').consume.mockRejectedValue(rejection());
    await expect(recordReauthFailure('u1')).resolves.toBeUndefined();
  });

  it('recordReauthFailure swallows a Redis outage (fail-open, logs)', async () => {
    lim('rl:reauth:user').consume.mockRejectedValue(new Error('redis down'));
    await expect(recordReauthFailure('u1')).resolves.toBeUndefined();
  });

  it('resetReauthFailures clears the bucket', async () => {
    await resetReauthFailures('u1');
    expect(lim('rl:reauth:user').delete).toHaveBeenCalledWith('u1');
  });
});

// ─── recovery / signup / forgot-password / AI ─────────────────────────────────

describe('simple consume-or-throw guards', () => {
  it('checkRecoveryIpRate throws RateLimitError when exhausted', async () => {
    lim('rl:recovery:ip').consume.mockRejectedValue(rejection());
    await expect(checkRecoveryIpRate('1.2.3.4')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('checkSignupRate passes with budget and throws when exhausted', async () => {
    await expect(checkSignupRate('1.2.3.4')).resolves.toBeUndefined();
    lim('rl:signup:ip').consume.mockRejectedValue(rejection());
    await expect(checkSignupRate('1.2.3.4')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('checkAiUserRate throws when exhausted', async () => {
    lim('rl:ai:user').consume.mockRejectedValue(rejection());
    await expect(checkAiUserRate('u1')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('checkQuickLinkRate throws when exhausted', async () => {
    lim('rl:quicklink:ip').consume.mockRejectedValue(rejection());
    await expect(checkQuickLinkRate('1.2.3.4')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('checkLibraryUploadRate throws when exhausted', async () => {
    lim('rl:library-upload:user').consume.mockRejectedValue(rejection());
    await expect(checkLibraryUploadRate('u1')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('checkReportDownloadRate passes with budget and throws when exhausted', async () => {
    await expect(checkReportDownloadRate('u1')).resolves.toBeUndefined();
    expect(lim('rl:report-download:user').consume).toHaveBeenCalledWith('u1');
    lim('rl:report-download:user').consume.mockRejectedValue(rejection());
    await expect(checkReportDownloadRate('u1')).rejects.toBeInstanceOf(RateLimitError);
  });
});

describe('checkForgotPasswordRate', () => {
  it('consumes both per-IP and per-email buckets when within budget', async () => {
    await checkForgotPasswordRate('1.2.3.4', 'a@b.com');
    expect(lim('rl:forgot:ip').consume).toHaveBeenCalledWith('1.2.3.4');
    expect(lim('rl:forgot:email').consume).toHaveBeenCalledWith('a@b.com');
  });

  it('throws on the per-IP bucket before touching the email bucket', async () => {
    lim('rl:forgot:ip').consume.mockRejectedValue(rejection());
    await expect(checkForgotPasswordRate('1.2.3.4', 'a@b.com')).rejects.toBeInstanceOf(RateLimitError);
    expect(lim('rl:forgot:email').consume).not.toHaveBeenCalled();
  });

  it('throws on the per-email bucket when the IP bucket passed', async () => {
    lim('rl:forgot:email').consume.mockRejectedValue(rejection());
    await expect(checkForgotPasswordRate('1.2.3.4', 'a@b.com')).rejects.toBeInstanceOf(RateLimitError);
  });
});

describe('tryReserveRecoveryEmail', () => {
  it('returns true when the email cool-down can be reserved', async () => {
    await expect(tryReserveRecoveryEmail('a@b.com')).resolves.toBe(true);
  });
  it('returns false when inside the 24h cool-down (consume rejects)', async () => {
    lim('rl:recovery:email').consume.mockRejectedValue(rejection());
    await expect(tryReserveRecoveryEmail('a@b.com')).resolves.toBe(false);
  });
});

// ─── portal v2 guards (throwRateLimited shared path) ──────────────────────────

describe('portal magic-link + OTP', () => {
  it('checkPortalMagicLinkRate consumes IP then lower-cased email', async () => {
    await checkPortalMagicLinkRate('1.2.3.4', 'A@B.com');
    expect(lim('rl:portal:magic-ip').consume).toHaveBeenCalledWith('1.2.3.4');
    expect(lim('rl:portal:magic-email').consume).toHaveBeenCalledWith('a@b.com');
  });
  it('checkPortalMagicLinkRate throws on the IP bucket', async () => {
    lim('rl:portal:magic-ip').consume.mockRejectedValue(rejection());
    await expect(checkPortalMagicLinkRate('1.2.3.4', 'a@b.com')).rejects.toBeInstanceOf(RateLimitError);
  });
  it('checkPortalMagicLinkRate throws on the email bucket', async () => {
    lim('rl:portal:magic-email').consume.mockRejectedValue(rejection());
    await expect(checkPortalMagicLinkRate('1.2.3.4', 'a@b.com')).rejects.toBeInstanceOf(RateLimitError);
  });
  it('checkPortalOtpSendRate throws when exhausted', async () => {
    lim('rl:portal:otp-send').consume.mockRejectedValue(rejection());
    await expect(checkPortalOtpSendRate('acct-1')).rejects.toBeInstanceOf(RateLimitError);
  });
});

describe('portal v2 throwRateLimited guards', () => {
  it('checkPortalSignupRate throws when exhausted', async () => {
    lim('rl:portal:signup-ip').consume.mockRejectedValue(rejection());
    await expect(checkPortalSignupRate('1.2.3.4')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('checkPortalInvitedSignupRate delegates to the signup bucket', async () => {
    lim('rl:portal:signup-ip').consume.mockRejectedValue(rejection());
    await expect(checkPortalInvitedSignupRate('1.2.3.4')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('checkPortalLoginRate keys on ip|lowercased-identifier', async () => {
    await checkPortalLoginRate('1.2.3.4', 'User@Mail.com');
    expect(lim('rl:portal:login').consume).toHaveBeenCalledWith('1.2.3.4|user@mail.com');
  });
  it('checkPortalLoginRate throws when exhausted', async () => {
    lim('rl:portal:login').consume.mockRejectedValue(rejection());
    await expect(checkPortalLoginRate('1.2.3.4', 'u@m.com')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('checkPortalForgotPasswordRate lower-cases the email and throws when exhausted', async () => {
    lim('rl:portal:forgot-email').consume.mockRejectedValue(rejection());
    await expect(checkPortalForgotPasswordRate('A@B.com')).rejects.toBeInstanceOf(RateLimitError);
    expect(lim('rl:portal:forgot-email').consume).toHaveBeenCalledWith('a@b.com');
  });

  it('checkPortalResendVerificationRate throws when exhausted', async () => {
    lim('rl:portal:resend-verify').consume.mockRejectedValue(rejection());
    await expect(checkPortalResendVerificationRate('a@b.com')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('checkPortalVerifyEmailRate throws when exhausted', async () => {
    lim('rl:portal:verify-email-ip').consume.mockRejectedValue(rejection());
    await expect(checkPortalVerifyEmailRate('1.2.3.4')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('checkPortalResetPasswordRate throws when exhausted', async () => {
    lim('rl:portal:reset-ip').consume.mockRejectedValue(rejection());
    await expect(checkPortalResetPasswordRate('1.2.3.4')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('checkPortalChangePasswordRate throws when exhausted', async () => {
    lim('rl:portal:change-pw').consume.mockRejectedValue(rejection());
    await expect(checkPortalChangePasswordRate('benef-1')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('checkPortalAssistantRate throws when exhausted', async () => {
    lim('rl:portal:assistant').consume.mockRejectedValue(rejection());
    await expect(checkPortalAssistantRate('benef-1')).rejects.toBeInstanceOf(RateLimitError);
  });

  it('all portal v2 guards pass when their bucket has budget', async () => {
    await expect(checkPortalSignupRate('1.2.3.4')).resolves.toBeUndefined();
    await expect(checkPortalResetPasswordRate('1.2.3.4')).resolves.toBeUndefined();
    await expect(checkPortalChangePasswordRate('benef-1')).resolves.toBeUndefined();
  });
});
