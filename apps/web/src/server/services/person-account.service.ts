// PersonAccount service — the portal authentication flow.
//
//   1. Beneficiary types email at /portal/login.
//   2. Magic link emailed (15 min, single use).
//   3. /portal/verify exchanges the link for a portal JWT (`role: "portal"`,
//      `otpVerifiedAt: 0`) and lands the user on the dashboard.
//   4. If sensitive data is requested (DMS read), the portal calls
//      /api/auth/portal/otp/send → SMS code → /api/auth/portal/otp/verify
//      which upgrades the JWT with `otpVerifiedAt: now()`.
//
// Tokens are URL-safe random hex; only their SHA-256 digest is stored in
// Postgres so a DB leak cannot replay an unconsumed link or OTP.
import { randomBytes, randomInt, createHash, timingSafeEqual } from 'node:crypto';
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from '../http/errors';
import type { RequestContext } from '../http/context';
import { generateCsrfToken } from '../auth/cookies';
import { signPortalAccessToken } from '../auth/portal-jwt';
import { sendSms } from './sms.service';
import { send as sendMail } from '../mailer';
import {
  consumeMagicLink,
  consumeOtp,
  create,
  createMagicLink,
  createOtp,
  findActiveByEmail,
  findActiveOtp,
  findById,
  findUnconsumedMagicLink,
  incrementOtpAttempts,
  listForAdmin,
  markLogin,
  setStatus,
  type PersonAccountRow,
} from '../repositories/person-account.repository';
import { env } from '../env';
import { logger } from '../logger';
import {
  checkPortalMagicLinkRate,
  checkPortalOtpSendRate,
} from '../auth/rate-limit';

const MAGIC_LINK_TTL_MIN = env.MAGIC_LINK_TTL_MIN;
const OTP_TTL_MIN = env.OTP_TTL_MIN;
const OTP_MAX_ATTEMPTS = 5;

function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

export interface PortalTokenPair {
  access: string;
  csrf: string;
}

async function issueTokens(account: PersonAccountRow, otpVerifiedAt: number): Promise<PortalTokenPair> {
  const access = await signPortalAccessToken({
    sub: account.id,
    beneficiaryId: account.beneficiaryId,
    email: account.email,
    // Legacy v1 magic-link/OTP tokens carry no session watermark.
    sessionVersion: 0,
    otpVerifiedAt,
    // AUTH-005: legacy v1 magic-link/OTP path does not create a `session`
    // row (no rotation, no admin viewer contract). Empty familyId means
    // logout is a no-op on the new table.
    familyId: '',
  });
  const csrf = generateCsrfToken();
  return { access, csrf };
}

// ─── Magic link ──────────────────────────────────────────────────────────────

export interface RequestMagicLinkInput {
  email: string;
  ip: string;
}

export interface RequestMagicLinkResult {
  /** Always true to the caller — even on unknown emails — to prevent enumeration. */
  ok: true;
}

export async function requestMagicLink(
  ctx: RequestContext,
  input: RequestMagicLinkInput,
): Promise<RequestMagicLinkResult> {
  await checkPortalMagicLinkRate(input.ip, input.email);

  const account = await findActiveByEmail(ctx.prisma, input.email);
  if (!account || account.status !== 'active') {
    // No-op response — still return ok so an attacker cannot probe for
    // registered emails.
    return { ok: true };
  }

  const rawToken = randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + MAGIC_LINK_TTL_MIN * 60 * 1000);

  await createMagicLink(ctx.prisma, {
    personAccountId: account.id,
    tokenHash,
    expiresAt,
    ipAddress: input.ip === 'unknown' ? null : input.ip,
  });

  const link = `${env.NEXT_PUBLIC_APP_URL}/portal/verify?token=${rawToken}`;
  await sendMail({
    to: account.email,
    subject: 'Tu enlace de acceso',
    text: `Accede al portal con este enlace (válido ${MAGIC_LINK_TTL_MIN} min): ${link}`,
    html: `<p>Accede al portal con este enlace (válido ${MAGIC_LINK_TTL_MIN} min):</p><p><a href="${link}">${link}</a></p>`,
  });

  return { ok: true };
}

// ─── Verify magic link ───────────────────────────────────────────────────────

export interface VerifyMagicLinkInput {
  token: string;
}

export interface VerifyMagicLinkResult {
  tokens: PortalTokenPair;
  account: {
    id: string;
    email: string;
    beneficiaryId: string;
    otpVerifiedAt: number;
  };
}

export async function verifyMagicLink(
  ctx: RequestContext,
  input: VerifyMagicLinkInput,
): Promise<VerifyMagicLinkResult> {
  const tokenHash = sha256Hex(input.token);
  const link = await findUnconsumedMagicLink(ctx.prisma, tokenHash);
  if (!link) throw new UnauthorizedError('magic_link_invalid');

  const account = await findById(ctx.prisma, link.personAccountId);
  if (!account) throw new UnauthorizedError('magic_link_invalid');
  if (account.status !== 'active') throw new ForbiddenError('portal_account_suspended');

  await ctx.prisma.$transaction(async (tx) => {
    await tx.person_account_magic_link.update({
      where: { id: link.id },
      data: { consumedAt: new Date() },
    });
    await tx.person_account.update({
      where: { id: account.id },
      data: { lastLoginAt: new Date(), updatedAt: Date.now() },
    });
  });

  const otpVerifiedAt = 0;
  const tokens = await issueTokens(account, otpVerifiedAt);
  return {
    tokens,
    account: {
      id: account.id,
      email: account.email,
      beneficiaryId: account.beneficiaryId,
      otpVerifiedAt,
    },
  };
}

// ─── OTP send ────────────────────────────────────────────────────────────────

export interface SendOtpResult {
  destinationMasked: string;
}

export async function sendOtp(
  ctx: RequestContext,
  accountId: string,
): Promise<SendOtpResult> {
  await checkPortalOtpSendRate(accountId);

  const account = await findById(ctx.prisma, accountId);
  if (!account) throw new NotFoundError('portal_account_missing');
  if (account.status !== 'active') throw new ForbiddenError('portal_account_suspended');
  if (!account.phone) throw new ConflictError('portal_account_no_phone');

  // 6-digit numeric, zero-padded. `randomInt` is uniform — preferred over a
  // `%` reduction of `randomBytes`.
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const codeHash = sha256Hex(code);
  const expiresAt = new Date(Date.now() + OTP_TTL_MIN * 60 * 1000);

  await createOtp(ctx.prisma, {
    personAccountId: account.id,
    codeHash,
    channel: 'sms',
    destination: account.phone,
    expiresAt,
  });

  const result = await sendSms({
    to: account.phone,
    body: `Tu código de acceso: ${code} (válido ${OTP_TTL_MIN} min)`,
  });
  if (!result.delivered) {
    logger.warn({ accountId, channel: 'sms' }, 'portal: OTP SMS not delivered');
  }

  return { destinationMasked: maskPhone(account.phone) };
}

// ─── OTP verify ──────────────────────────────────────────────────────────────

export interface VerifyOtpInput {
  code: string;
}

export interface VerifyOtpResult {
  tokens: PortalTokenPair;
  otpVerifiedAt: number;
}

export async function verifyOtp(
  ctx: RequestContext,
  accountId: string,
  input: VerifyOtpInput,
): Promise<VerifyOtpResult> {
  const otp = await findActiveOtp(ctx.prisma, accountId);
  if (!otp) throw new UnauthorizedError('otp_invalid');

  if (otp.attemptCount >= OTP_MAX_ATTEMPTS) {
    await consumeOtp(ctx.prisma, otp.id);
    throw new UnauthorizedError('otp_locked');
  }

  const expected = Buffer.from(otp.codeHash);
  const got = Buffer.from(sha256Hex(input.code));
  const ok = expected.length === got.length && timingSafeEqual(expected, got);
  if (!ok) {
    await incrementOtpAttempts(ctx.prisma, otp.id);
    throw new UnauthorizedError('otp_invalid');
  }

  await consumeOtp(ctx.prisma, otp.id);

  const account = await findById(ctx.prisma, accountId);
  if (!account) throw new UnauthorizedError('portal_account_missing');

  const otpVerifiedAt = Math.floor(Date.now() / 1000);
  const tokens = await issueTokens(account, otpVerifiedAt);
  await markLogin(ctx.prisma, accountId);

  return { tokens, otpVerifiedAt };
}

// ─── Admin activate / suspend ────────────────────────────────────────────────

export async function adminSetStatus(
  ctx: RequestContext,
  accountId: string,
  status: 'active' | 'suspended',
): Promise<PersonAccountRow> {
  const existing = await findById(ctx.prisma, accountId);
  if (!existing) throw new NotFoundError('portal_account_missing');
  return setStatus(ctx.prisma, accountId, status);
}

// ─── Admin create (provision new portal identity for a beneficiary) ──────────

export interface AdminCreateInput {
  beneficiaryId: string;
  email: string;
  phone?: string | null;
}

export async function adminCreate(
  ctx: RequestContext,
  input: AdminCreateInput,
): Promise<PersonAccountRow> {
  const beneficiary = await ctx.prisma.beneficiary.findFirst({
    where: { id: input.beneficiaryId, softDelete: false },
    select: { id: true },
  });
  if (!beneficiary) throw new NotFoundError('beneficiary_missing');

  const existing = await ctx.prisma.person_account.findUnique({
    where: { beneficiaryId: input.beneficiaryId },
    select: { id: true },
  });
  if (existing) throw new ConflictError('person_account_exists');

  return create(ctx.prisma, input);
}

/** List portal accounts for the admin dashboard. */
export async function adminList(
  ctx: RequestContext,
  opts: { q?: string; status?: 'active' | 'suspended'; limit: number; offset: number },
) {
  return listForAdmin(ctx.prisma, opts);
}

function maskPhone(phone: string): string {
  if (phone.length <= 4) return '***';
  return `${phone.slice(0, 3)}***${phone.slice(-2)}`;
}
