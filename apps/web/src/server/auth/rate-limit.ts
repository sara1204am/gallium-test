// Rate limiters backed by Redis. Two limiters for /api/auth/login per
// security.md §Auth: 5/min/IP + 10 failed attempts/email/hour lockout.
import { RateLimiterRedis } from 'rate-limiter-flexible';
import { redis } from '../redis';
import { RateLimitError } from '../http/errors';
import { logger } from '../logger';

// Names of the buckets whose outage must fail-CLOSED rather than fail-open.
// When Redis is unreachable on a `recordLoginFailure` call we want the login
// route to learn about the outage (and ultimately return 5xx) rather than
// silently dropping the failure counter — that would let a Redis blip remove
// the credential-stuffing guard. `loginPerIp` is intentionally NOT in the set:
// it is a throughput rate-limit, not a lockout, and a per-process memory
// fallback is acceptable for it.
export const AUTH_BUCKETS = new Set(['loginFailPerEmailIp', 'loginFailPerEmailGlobal']);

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
  // `loginPerIp` is a throughput limiter (not in AUTH_BUCKETS) — fail-open is
  // acceptable there. `loginFailPerEmailIp` and `loginFailPerEmailGlobal` ARE
  // in AUTH_BUCKETS — when Redis is down we must not silently let attempts
  // through; throw a 503-shaped error so the route returns 5xx, not 429.
  try {
    await loginPerIp.consume(ip);
  } catch (rejRes: unknown) {
    if (isLimiterRejection(rejRes)) {
      throw new RateLimitError(Math.ceil((rejRes.msBeforeNext ?? 60_000) / 1000));
    }
    throw rejRes; // Redis down on loginPerIp → re-throw (route maps to 5xx)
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

function isLimiterRejection(err: unknown): err is { msBeforeNext?: number; remainingPoints?: number } {
  return (
    typeof err === 'object' &&
    err !== null &&
    ('msBeforeNext' in err || 'remainingPoints' in err)
  );
}

export async function recordLoginFailure(email: string, ip: string): Promise<void> {
  await consumeAuthFailureBucket(
    loginFailPerEmailIp,
    emailIpKey(email, ip),
    'loginFailPerEmailIp',
  );
  await consumeAuthFailureBucket(
    loginFailPerEmailGlobal,
    email.toLowerCase(),
    'loginFailPerEmailGlobal',
  );
}

/**
 * Consume one point from `bucket` under the auth-failure-recording policy.
 *
 * If `name` is in `AUTH_BUCKETS` the rejection is propagated (fail-closed) —
 * Redis is the source of truth for the lockout counter and an outage there
 * must not silently allow a brute-force attempt through. For non-auth buckets
 * the rejection is logged and swallowed (fail-open) so a temporary limiter
 * blip doesn't take a non-critical flow down. Exported for testability.
 */
export async function consumeAuthFailureBucket(
  bucket: RateLimiterRedis,
  key: string,
  name: string,
): Promise<void> {
  try {
    await bucket.consume(key);
  } catch (err) {
    if (AUTH_BUCKETS.has(name)) {
      throw err;
    }
    logger.warn({ bucket: name, err }, 'auth-failure-bucket: fail-open on limiter error');
  }
}

export async function resetLoginFailures(email: string, ip: string): Promise<void> {
  await loginFailPerEmailIp.delete(emailIpKey(email, ip));
  await loginFailPerEmailGlobal.delete(email.toLowerCase());
}

// Step-up re-authentication (ConfirmActionDialog) — a SEPARATE bucket from
// login. Reauth is invoked far more often than login (e.g. deleting several
// rows in a row), and a failed reauth must NOT consume the login lockout
// bucket — otherwise a user fat-fingering their password in a confirm modal
// could lock themselves out of /login. Keyed on the authenticated userId
// (the session already proves who they are). 10 failures/hour/user.
export const reauthPerUser = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:reauth:user',
  points: 10,
  duration: 60 * 60, // 1 hour
  blockDuration: 60 * 60,
});

// Pre-check: throw 429 if the user is already locked out, WITHOUT consuming a
// point (mirrors the login lockout-check shape). Call before verifying.
export async function checkReauthRate(userId: string): Promise<void> {
  const status = await reauthPerUser.get(userId);
  if (status && status.remainingPoints <= 0) {
    throw new RateLimitError(Math.ceil(status.msBeforeNext / 1000));
  }
}

// Record one failed reauth attempt (consumes a point). Fail-open on a limiter
// outage: a Redis blip must not block the user from confirming a legitimate
// action — the action itself still re-checks ACL server-side.
export async function recordReauthFailure(userId: string): Promise<void> {
  try {
    await reauthPerUser.consume(userId);
  } catch (err) {
    if (isLimiterRejection(err)) return; // expected rejection when over budget
    logger.warn({ bucket: 'reauthPerUser', err }, 'reauth-failure-bucket: fail-open on limiter error');
  }
}

// Clear the reauth lockout after a successful verification.
export async function resetReauthFailures(userId: string): Promise<void> {
  await reauthPerUser.delete(userId);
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

// ─── Report download (per-user) ──────────────────────────────────────────────
// The authenticated report-download endpoint streams a generated file to an
// authorized user. Without a cap, a single account can enumerate/exfiltrate
// reports in bulk. 60 downloads per user per hour — same magnitude as the
// library upload bucket, generous for normal use but a brake on automation.
// Throughput limiter: fail-open is acceptable (the route still enforces
// per-report authorization), matching `checkLibraryUploadRate` / QuickLink.
export const reportDownloadPerUser = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:report-download:user',
  points: 60,
  duration: 60 * 60, // 1 hour
  blockDuration: 60 * 60,
});

export async function checkReportDownloadRate(userId: string): Promise<void> {
  try {
    await reportDownloadPerUser.consume(userId);
  } catch (rejRes: unknown) {
    const r = rejRes as { msBeforeNext?: number };
    throw new RateLimitError(Math.ceil((r.msBeforeNext ?? 3600_000) / 1000));
  }
}

// ─── Portal v2 auth (spec §9.3) ───────────────────────────────────────────────
// Each limiter mirrors one row of the rate-limit table. Keys are caller-chosen
// (IP, IP+username, email, beneficiaryId) per the "Por" column. All throw a
// 429 RateLimitError on breach so the route returns the `rate_limited` code.

function throwRateLimited(rejRes: unknown, fallbackMs: number): never {
  const r = rejRes as { msBeforeNext?: number };
  throw new RateLimitError(Math.ceil((r.msBeforeNext ?? fallbackMs) / 1000));
}

// signup — 5/hour/IP.
const portalSignupPerIp = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:portal:signup-ip',
  points: 5,
  duration: 60 * 60,
  blockDuration: 60 * 60,
});

export async function checkPortalSignupRate(ip: string): Promise<void> {
  try {
    await portalSignupPerIp.consume(ip);
  } catch (rejRes) {
    throwRateLimited(rejRes, 3600_000);
  }
}

// login — 10/15min per (IP + username).
const portalLoginPerIpUser = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:portal:login',
  points: 10,
  duration: 15 * 60,
  blockDuration: 15 * 60,
});

export async function checkPortalLoginRate(ip: string, usernameOrEmail: string): Promise<void> {
  try {
    await portalLoginPerIpUser.consume(`${ip}|${usernameOrEmail.toLowerCase()}`);
  } catch (rejRes) {
    throwRateLimited(rejRes, 15 * 60_000);
  }
}

// forgot-password — 3/hour/email.
const portalForgotPerEmail = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:portal:forgot-email',
  points: 3,
  duration: 60 * 60,
  blockDuration: 60 * 60,
});

export async function checkPortalForgotPasswordRate(email: string): Promise<void> {
  try {
    await portalForgotPerEmail.consume(email.toLowerCase());
  } catch (rejRes) {
    throwRateLimited(rejRes, 3600_000);
  }
}

// resend-verification — 1/5min/email.
const portalResendVerifyPerEmail = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:portal:resend-verify',
  points: 1,
  duration: 5 * 60,
  blockDuration: 5 * 60,
});

export async function checkPortalResendVerificationRate(email: string): Promise<void> {
  try {
    await portalResendVerifyPerEmail.consume(email.toLowerCase());
  } catch (rejRes) {
    throwRateLimited(rejRes, 5 * 60_000);
  }
}

// verify-email — 10/15min/IP.
const portalVerifyEmailPerIp = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:portal:verify-email-ip',
  points: 10,
  duration: 15 * 60,
  blockDuration: 15 * 60,
});

export async function checkPortalVerifyEmailRate(ip: string): Promise<void> {
  try {
    await portalVerifyEmailPerIp.consume(ip);
  } catch (rejRes) {
    throwRateLimited(rejRes, 15 * 60_000);
  }
}

// reset-password — 5/hour/IP.
const portalResetPasswordPerIp = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:portal:reset-ip',
  points: 5,
  duration: 60 * 60,
  blockDuration: 60 * 60,
});

export async function checkPortalResetPasswordRate(ip: string): Promise<void> {
  try {
    await portalResetPasswordPerIp.consume(ip);
  } catch (rejRes) {
    throwRateLimited(rejRes, 3600_000);
  }
}

// change-password — 5/hour/beneficiaryId.
const portalChangePasswordPerAccount = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:portal:change-pw',
  points: 5,
  duration: 60 * 60,
  blockDuration: 60 * 60,
});

export async function checkPortalChangePasswordRate(beneficiaryId: string): Promise<void> {
  try {
    await portalChangePasswordPerAccount.consume(beneficiaryId);
  } catch (rejRes) {
    throwRateLimited(rejRes, 3600_000);
  }
}

// signup-with-invitation shares the per-IP signup bucket (same abuse surface:
// scripted account creation). Spec §9.3 lists no dedicated row for it.
export async function checkPortalInvitedSignupRate(ip: string): Promise<void> {
  return checkPortalSignupRate(ip);
}

// ─── Portal assistant (read-only AI) — 30/hour/beneficiaryId ─────────────────
const portalAssistantPerUser = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: 'rl:portal:assistant',
  points: 30,
  duration: 60 * 60,
  blockDuration: 60 * 60,
});

export async function checkPortalAssistantRate(beneficiaryId: string): Promise<void> {
  try {
    await portalAssistantPerUser.consume(beneficiaryId);
  } catch (rejRes) {
    throwRateLimited(rejRes, 3600_000);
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
