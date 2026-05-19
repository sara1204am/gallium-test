// Rate limiters backed by Redis. Two limiters for /api/auth/login per
// security.md §Auth: 5/min/IP + 10 failed attempts/email/hour lockout.
import { RateLimiterRedis } from 'rate-limiter-flexible';
import { redis } from '../redis';
import { RateLimitError } from '../http/errors';

export const loginPerIp = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:login:ip',
  points: 5,
  duration: 60, // seconds
  blockDuration: 60,
});

// Lockout was historically per-email — but that lets anyone DoS any known
// account by feeding 10 wrong passwords (legacy behaviour). We key the
// lockout on the (email, IP) tuple instead: an attacker can still lock their
// own bucket but a victim logging in from her real IP keeps trying.
// The tradeoff is that a determined attacker with many IPs can still saturate
// the email-side counter; we keep a global per-email counter at a much higher
// threshold (50/h) as a defence against truly distributed brute-force.
export const loginFailPerEmailIp = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:login:fail-email-ip',
  points: 10,
  duration: 60 * 60, // 1 hour
  blockDuration: 60 * 60,
});

export const loginFailPerEmailGlobal = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:login:fail-email-global',
  points: 50,
  duration: 60 * 60,
  blockDuration: 60 * 60,
});

function emailIpKey(email: string, ip: string): string {
  return `${email.toLowerCase()}|${ip}`;
}

export async function checkLoginRate(ip: string, email?: string): Promise<void> {
  try {
    await loginPerIp.consume(ip);
  } catch (rejRes: unknown) {
    const r = rejRes as { msBeforeNext?: number };
    throw new RateLimitError(Math.ceil((r.msBeforeNext ?? 60_000) / 1000));
  }
  if (email) {
    const tupleStatus = await loginFailPerEmailIp.get(emailIpKey(email, ip));
    if (tupleStatus && tupleStatus.remainingPoints <= 0) {
      throw new RateLimitError(Math.ceil(tupleStatus.msBeforeNext / 1000));
    }
    const globalStatus = await loginFailPerEmailGlobal.get(email.toLowerCase());
    if (globalStatus && globalStatus.remainingPoints <= 0) {
      throw new RateLimitError(Math.ceil(globalStatus.msBeforeNext / 1000));
    }
  }
}

export async function recordLoginFailure(email: string, ip: string): Promise<void> {
  try {
    await loginFailPerEmailIp.consume(emailIpKey(email, ip));
  } catch {
    /* already blocked */
  }
  try {
    await loginFailPerEmailGlobal.consume(email.toLowerCase());
  } catch {
    /* already blocked */
  }
}

export async function resetLoginFailures(email: string, ip: string): Promise<void> {
  await loginFailPerEmailIp.delete(emailIpKey(email, ip));
  await loginFailPerEmailGlobal.delete(email.toLowerCase());
}

// Passkey recovery — per PASSKEY_RECOVERY_PROPOSAL.md §Security:
//   - 5 recovery attempts per IP per hour
//   - 1 magic-link per email per 24h (the link itself; per-user)
//
// Use `consume` for IP (counts every attempt) and `set` for email cool-down
// (idempotent: writing the same key with a long block extends, not stacks).
export const recoveryPerIp = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:recovery:ip',
  points: 5,
  duration: 60 * 60,
  blockDuration: 60 * 60,
});

const RECOVERY_EMAIL_COOLDOWN_SEC = 24 * 60 * 60;
export const recoveryLinkPerEmail = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:recovery:email',
  points: 1,
  duration: RECOVERY_EMAIL_COOLDOWN_SEC,
  blockDuration: RECOVERY_EMAIL_COOLDOWN_SEC,
});

export async function checkRecoveryIpRate(ip: string): Promise<void> {
  try {
    await recoveryPerIp.consume(ip);
  } catch (rejRes: unknown) {
    const r = rejRes as { msBeforeNext?: number };
    throw new RateLimitError(Math.ceil((r.msBeforeNext ?? 3600_000) / 1000));
  }
}

// Signup — 10 attempts/hour/IP to blunt bulk account creation.
export const signupPerIp = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:signup:ip',
  points: 10,
  duration: 60 * 60,
  blockDuration: 60 * 60,
});

export async function checkSignupRate(ip: string): Promise<void> {
  try {
    await signupPerIp.consume(ip);
  } catch (rejRes: unknown) {
    const r = rejRes as { msBeforeNext?: number };
    throw new RateLimitError(Math.ceil((r.msBeforeNext ?? 3600_000) / 1000));
  }
}

// Forgot password — 5/hour/IP + 3/hour/email to prevent enumeration abuse.
export const forgotPasswordPerIp = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:forgot:ip',
  points: 5,
  duration: 60 * 60,
  blockDuration: 60 * 60,
});

export const forgotPasswordPerEmail = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:forgot:email',
  points: 3,
  duration: 60 * 60,
  blockDuration: 60 * 60,
});

export async function checkForgotPasswordRate(ip: string, email: string): Promise<void> {
  try {
    await forgotPasswordPerIp.consume(ip);
  } catch (rejRes: unknown) {
    const r = rejRes as { msBeforeNext?: number };
    throw new RateLimitError(Math.ceil((r.msBeforeNext ?? 3600_000) / 1000));
  }
  try {
    await forgotPasswordPerEmail.consume(email);
  } catch (rejRes: unknown) {
    const r = rejRes as { msBeforeNext?: number };
    throw new RateLimitError(Math.ceil((r.msBeforeNext ?? 3600_000) / 1000));
  }
}

// AI per-user budget (Tier 1: 10/min/user). Tier 2 adds proper cost-based
// caps from cost_budgets table; this is just a sane DoS guard.
export const aiPerUser = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:ai:user',
  points: 10,
  duration: 60,
  blockDuration: 60,
});

export async function checkAiUserRate(userId: string): Promise<void> {
  try {
    await aiPerUser.consume(userId);
  } catch (rejRes: unknown) {
    const r = rejRes as { msBeforeNext?: number };
    throw new RateLimitError(Math.ceil((r.msBeforeNext ?? 60_000) / 1000));
  }
}

// Returns true if a fresh magic-link can be issued for this email; false if
// inside the 24h cool-down. Caller decides whether to keep the response shape
// identical (for email enumeration) even when false.
export async function tryReserveRecoveryEmail(email: string): Promise<boolean> {
  try {
    await recoveryLinkPerEmail.consume(email);
    return true;
  } catch {
    return false;
  }
}

// ─── Portal (Tier 3) ─────────────────────────────────────────────────────────
// Three guards on the beneficiary-portal magic-link flow:
//   - per-IP: 10/h to blunt scripted enumeration.
//   - per-email: 3/h to keep an attacker from spamming a single inbox.
//   - per-account verify failures: 5/h before the row is purged.
// OTP send/verify limits live on top: 3 OTPs/email/h, 5 verify attempts
// before the row is consumed.
export const portalMagicLinkPerIp = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:portal:magic-ip',
  points: 10,
  duration: 60 * 60,
  blockDuration: 60 * 60,
});

export const portalMagicLinkPerEmail = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:portal:magic-email',
  points: 3,
  duration: 60 * 60,
  blockDuration: 60 * 60,
});

export const portalOtpSendPerAccount = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:portal:otp-send',
  points: 3,
  duration: 60 * 60,
  blockDuration: 60 * 60,
});

export async function checkPortalMagicLinkRate(ip: string, email: string): Promise<void> {
  try {
    await portalMagicLinkPerIp.consume(ip);
  } catch (rejRes: unknown) {
    const r = rejRes as { msBeforeNext?: number };
    throw new RateLimitError(Math.ceil((r.msBeforeNext ?? 3600_000) / 1000));
  }
  try {
    await portalMagicLinkPerEmail.consume(email.toLowerCase());
  } catch (rejRes: unknown) {
    const r = rejRes as { msBeforeNext?: number };
    throw new RateLimitError(Math.ceil((r.msBeforeNext ?? 3600_000) / 1000));
  }
}

export async function checkPortalOtpSendRate(accountId: string): Promise<void> {
  try {
    await portalOtpSendPerAccount.consume(accountId);
  } catch (rejRes: unknown) {
    const r = rejRes as { msBeforeNext?: number };
    throw new RateLimitError(Math.ceil((r.msBeforeNext ?? 3600_000) / 1000));
  }
}

// ─── Library upload init (per-user) ──────────────────────────────────────────
// Bound abuse on the multipart init and replace init endpoints.
// 30 upload inits per user per hour — enough for typical bulk sessions.
export const libraryUploadInitPerUser = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:library-upload:user',
  points: 30,
  duration: 60 * 60, // 1 hour
  blockDuration: 60 * 60,
});

export async function checkLibraryUploadRate(userId: string): Promise<void> {
  try {
    await libraryUploadInitPerUser.consume(userId);
  } catch (rejRes: unknown) {
    const r = rejRes as { msBeforeNext?: number };
    throw new RateLimitError(Math.ceil((r.msBeforeNext ?? 3600_000) / 1000));
  }
}

// ─── QuickLink public surface ─────────────────────────────────────────────────
// Unauthenticated traffic can hit /library/ql/[slug] and
// /api/library/ql/[slug]/download without a session cookie, so we rate-limit
// by IP to prevent enumeration and hotlinking abuse.
// 60 requests/minute per IP with a 60-second block on breach.
const quickLinkPerIp = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:quicklink:ip',
  points: 60,
  duration: 60, // seconds
  blockDuration: 60,
});

export async function checkQuickLinkRate(ip: string): Promise<void> {
  try {
    await quickLinkPerIp.consume(ip);
  } catch (rejRes: unknown) {
    const r = rejRes as { msBeforeNext?: number };
    throw new RateLimitError(Math.ceil((r.msBeforeNext ?? 60_000) / 1000));
  }
}
