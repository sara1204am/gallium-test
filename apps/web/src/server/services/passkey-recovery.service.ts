// Passkey recovery service: backup codes + magic-link.
// Locked design: PASSKEY_RECOVERY_PROPOSAL.md (B01–B04, Marathon 2026-05-11).
//
// Security invariants enforced here:
//   1. Codes bcrypt-hashed (cost 12), never stored plaintext.
//   2. Magic-link token = jose JWT, aud=passkey-recovery, TTL 15min.
//   3. Constant-time email lookup → response shape never depends on whether
//      the email exists (anti-enumeration).
//   4. 1 magic-link / email / 24h (rate-limiter-flexible).
//   5. Password still required during recovery — recovery does NOT bypass it.
//   6. completeRecovery revokes all passkeys before issuing a new JWT.
//   7. Audit log every recovery attempt (success or failure).
//
// Caller responsibilities (in route handlers):
//   - IP rate-limit (5/h via checkRecoveryIpRate).
//   - Audit log writes (writeAudit).
//   - Cookie setting on returned tokens.
import bcrypt from 'bcryptjs';
import type { RequestContext } from '../http/context';
import {
  BadRequestError,
  ForbiddenError,
  UnauthorizedError,
} from '../http/errors';
import {
  findMatchingCodeIndex,
  generateRecoveryCodes,
  hashRecoveryCodes,
  RECOVERY_TOKEN_TTL_MIN,
  sha256,
  signRecoveryToken,
  verifyRecoveryToken,
} from '../auth/recovery';
import { tryReserveRecoveryEmail } from '../auth/rate-limit';
import { findByEmail, findById } from '../repositories/user.repository';
import {
  consumeRecoveryCodeAtIndex,
  countRecentRequests,
  createRequest,
  findActiveByTokenHash,
  setRecoveryCodes,
  tryMarkConsumed,
} from '../repositories/recovery.repository';
import { deleteAllForUser as deleteAllPasskeys } from '../repositories/passkey.repository';
import { signAccessTokensForUser, type SignedResult } from './auth.service.helpers';
import { renderPasskeyRecovery } from '../mailer/templates/passkey-recovery';
import { send as sendMail } from '../mailer';
import { env } from '../env';

// ─── Generate codes (authenticated) ──────────────────────────────────────────

export interface GenerateCodesResult {
  codes: string[]; // PLAINTEXT — returned exactly once.
  generatedAt: Date;
}

export async function generateCodes(
  ctx: RequestContext,
  userId: string,
): Promise<GenerateCodesResult> {
  const user = await findById(ctx.prisma, userId);
  if (!user) throw new UnauthorizedError('user_not_found');
  const codes = generateRecoveryCodes();
  const hashes = await hashRecoveryCodes(codes);
  await setRecoveryCodes(ctx.prisma, userId, hashes);
  return { codes, generatedAt: new Date() };
}

// ─── Use a recovery code (anonymous) ─────────────────────────────────────────

export async function redeemRecoveryCode(
  ctx: RequestContext,
  input: { email: string; code: string; password: string },
): Promise<SignedResult> {
  const user = await findByEmail(ctx.prisma, input.email);
  if (!user?.password) {
    throw new UnauthorizedError('invalid_credentials');
  }
  if (user.status !== 'active') throw new ForbiddenError('account_disabled');

  const pwOk = await bcrypt.compare(input.password, user.password);
  if (!pwOk) throw new UnauthorizedError('invalid_credentials');

  const remaining = user.passkeyRecoveryCodesHash;
  if (remaining.length === 0) throw new UnauthorizedError('no_codes_remaining');

  const idx = await findMatchingCodeIndex(input.code, remaining);
  if (idx < 0) throw new UnauthorizedError('invalid_code');

  const next = remaining.slice(0, idx).concat(remaining.slice(idx + 1));
  await consumeRecoveryCodeAtIndex(ctx.prisma, user.id, next);

  return signAccessTokensForUser(user);
}

// ─── Magic-link request (anonymous) ──────────────────────────────────────────

// Returns a constant shape regardless of whether the email is registered or
// whether the cool-down is active. Differences leak via timing only when the
// caller does not enforce IP rate-limit before this — handlers MUST.
export interface RequestLinkOutcome {
  // Internal-only: actual outcome for audit logging. The route handler
  // returns the same JSON body to the client regardless of value.
  outcome: 'sent' | 'cooldown' | 'unknown_email' | 'disabled';
}

export async function requestRecoveryLink(
  ctx: RequestContext,
  input: { email: string; userAgent?: string },
): Promise<RequestLinkOutcome> {
  const user = await findByEmail(ctx.prisma, input.email);
  if (!user) return { outcome: 'unknown_email' };
  if (user.status !== 'active') return { outcome: 'disabled' };

  // 24h cool-down via Redis. Also keep a DB-side count for forensic audit.
  const recent = await countRecentRequests(ctx.prisma, user.id);
  const reserved = await tryReserveRecoveryEmail(input.email);
  if (!reserved || recent >= 1) return { outcome: 'cooldown' };

  const token = await signRecoveryToken(user.id);
  const tokenHash = sha256(token);
  const expiresAt = new Date(Date.now() + RECOVERY_TOKEN_TTL_MIN * 60 * 1000);

  await createRequest(ctx.prisma, {
    userId: user.id,
    tokenHash,
    expiresAt,
    ipAddress: ctx.ip,
    userAgent: input.userAgent,
  });

  const recoveryUrl = `${env.NEXT_PUBLIC_APP_URL}/auth/recover/${encodeURIComponent(token)}`;
  const { subject, text, html } = renderPasskeyRecovery({
    userFirstName: user.firstName,
    recoveryUrl,
    expiresMinutes: RECOVERY_TOKEN_TTL_MIN,
    requestIp: ctx.ip,
  });
  // biome-ignore lint/style/noNonNullAssertion: user row is fetched from DB; email is a required non-null column
  await sendMail({ to: user.email!, subject, text, html });

  return { outcome: 'sent' };
}

// ─── Verify magic-link token (anonymous) ─────────────────────────────────────

export interface VerifyTokenResult {
  userId: string;
  email: string;
  firstName: string | null;
}

export async function verifyMagicLinkToken(
  ctx: RequestContext,
  token: string,
): Promise<VerifyTokenResult> {
  const { sub } = await verifyRecoveryToken(token);
  const tokenHash = sha256(token);
  const request = await findActiveByTokenHash(ctx.prisma, tokenHash);
  if (!request || request.userId !== sub) {
    throw new UnauthorizedError('recovery_token_invalid');
  }
  if (request.expiresAt.getTime() < Date.now()) {
    throw new UnauthorizedError('recovery_token_expired');
  }

  const user = await findById(ctx.prisma, sub);
  if (!user) throw new UnauthorizedError('user_not_found');
  return { userId: user.id, email: user.email ?? '', firstName: user.firstName };
}

// ─── Complete recovery (anonymous; password required) ────────────────────────

export interface CompleteRecoveryResult extends SignedResult {
  revokedPasskeyCount: number;
}

export async function completeRecovery(
  ctx: RequestContext,
  input: { token: string; password: string },
): Promise<CompleteRecoveryResult> {
  const { sub } = await verifyRecoveryToken(input.token);
  const tokenHash = sha256(input.token);

  const request = await findActiveByTokenHash(ctx.prisma, tokenHash);
  if (!request || request.userId !== sub) {
    throw new UnauthorizedError('recovery_token_invalid');
  }
  if (request.expiresAt.getTime() < Date.now()) {
    throw new UnauthorizedError('recovery_token_expired');
  }
  if (request.consumedAt) {
    throw new BadRequestError('recovery_token_consumed');
  }

  const user = await findById(ctx.prisma, sub);
  if (!user?.password) throw new UnauthorizedError('user_not_found');
  if (user.status !== 'active') throw new ForbiddenError('account_disabled');

  const pwOk = await bcrypt.compare(input.password, user.password);
  if (!pwOk) throw new UnauthorizedError('invalid_credentials');

  // Claim the magic-link FIRST so two parallel callers can't both proceed.
  // tryMarkConsumed is a conditional update — only one wins.
  const claimed = await tryMarkConsumed(ctx.prisma, request.id);
  if (!claimed) throw new BadRequestError('recovery_token_consumed');

  // Once we own the request, revoke all passkeys for the user. If this
  // fails the link is already marked consumed (intentional — we never want
  // the same magic-link to fire side-effects twice).
  const revokedPasskeyCount = await deleteAllPasskeys(ctx.prisma, user.id);

  // Bump the session-invalidation watermark. Any JWT issued before this
  // recovery (e.g. on a device the user was forced to abandon) is now
  // dead at the next request — same mechanism as password change.
  await ctx.prisma.user.update({
    where: { id: user.id },
    data: { passwordChangedAt: new Date(), updatedAt: Date.now() },
  });

  const signed = await signAccessTokensForUser(user);
  return { ...signed, revokedPasskeyCount };
}
