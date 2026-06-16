// Portal v2 — auth service (spec §3.1, §4.1-4.3, §9.1-9.2, §10.4).
//
// The beneficiary IS the auth subject (big-bang replacement of v1
// person_account magic-link/OTP). Username+password, email verification,
// lockout, session-version watermark, forgot/reset/change password.
//
// Security invariants:
//   - beneficiaryId is NEVER taken from a request body — only from the JWT.
//   - Tokens are hashed (sha256) before storage; raw tokens only ride email.
//   - Enumeration-safe: forgot-password always resolves 200; signup distinguishes
//     EMAIL_TAKEN / USERNAME_TAKEN only because the signup form needs the field.
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import type { RequestContext } from '../http/context';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '../http/errors';
import {
  findByUsernameOrEmail,
  findById,
  isEmailTaken,
  isUsernameTaken,
  firstOfficeId,
  createBeneficiarySelfSignup,
  findActiveInvitationByHash,
  consumeInvitation,
  createEmailVerification,
  findActiveEmailVerification,
  consumeEmailVerification,
  invalidateEmailVerifications,
  createPasswordReset,
  findActivePasswordReset,
  consumePasswordReset,
  setPasswordAndBumpSession,
  recordLogin,
  type PortalAuthBeneficiary,
} from '../repositories/portal-auth.repository';
import { beneficiaryConsentSatisfied } from '../repositories/consent.repository';
import { isLocked, registerFailedLogin } from './account-lockout.service';
import { signPortalAccessToken } from '../auth/portal-jwt';
import { generateCsrfToken } from '../auth/cookies';
import { emailQueue } from '../queues/email.queue';
import { entityAuditQueue } from '../queues/entity-audit.queue';
import { renderPortalVerifyEmail } from '../mailer/templates/portal-verify-email';
import { renderPortalResetPassword } from '../mailer/templates/portal-reset-password';
import { env } from '../env';
import {
  type PortalSignupInput,
  type PortalSignupInvitedInput,
  type PortalLoginInput,
  PORTAL_LOCALES,
  type PortalLocale,
} from '@ga10/shared';
import { generateSessionFamilyId, recordSessionRefresh } from './session.service';
import { hashIp } from '../auth/refresh';

const BCRYPT_COST = 12;
const VERIFY_TTL_HOURS = env.PORTAL_VERIFY_EMAIL_TTL_HOURS;
const RESET_TTL_MINUTES = env.PORTAL_RESET_PASSWORD_TTL_MIN;

function sha256(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

// 6-char verification code (spec: 6-char token, 24h). Uppercase alnum minus
// ambiguous chars so it's also human-typable from the email.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function generateVerificationCode(): string {
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length];
  }
  return out;
}

function toLocale(value: string | null | undefined): PortalLocale {
  return (PORTAL_LOCALES as readonly string[]).includes(value ?? '')
    ? (value as PortalLocale)
    : 'en';
}

async function audit(
  ctx: RequestContext,
  beneficiaryId: string,
  event: string,
  userId: string | null = null,
): Promise<void> {
  try {
    await entityAuditQueue.add('audit', {
      model: 'beneficiary',
      entityId: beneficiaryId,
      operation: 'update',
      userId,
      diffJson: { event },
    });
  } catch (err) {
    ctx.logger.warn({ err, beneficiaryId, event }, 'portal-auth: audit enqueue failed');
  }
}

// ── Token issuance ───────────────────────────────────────────────────────────
export interface PortalSession {
  access: string;
  csrf: string;
  familyId: string;
}

interface IssueSessionOpts {
  userAgent: string;
  ip: string;
}

/**
 * Mint a fresh access token + CSRF + AUTH-005 `familyId`, and stamp the
 * matching `session` row. UA + IP come from the route handler (this
 * service is HTTP-agnostic; the wrapper passes them in).
 */
async function issueSession(
  ctx: RequestContext,
  b: PortalAuthBeneficiary,
  opts: IssueSessionOpts,
): Promise<PortalSession> {
  const familyId = generateSessionFamilyId();
  const access = await signPortalAccessToken({
    // v2: subject === beneficiaryId (the cross-token guard in with-portal-auth
    // keys v2 vs legacy on this equality).
    sub: b.id,
    beneficiaryId: b.id,
    email: b.email ?? '',
    sessionVersion: b.sessionVersion,
    otpVerifiedAt: 0,
    familyId,
  });
  // AUTH-005: portal session rows. The portal flow has no real refresh
  // token family, so the session table is the only audit record.
  await recordSessionRefresh(ctx.prisma, {
    familyId,
    beneficiaryId: b.id,
    kind: 'PORTAL',
    userAgent: opts.userAgent.slice(0, 500) || null,
    ipHash: opts.ip ? hashIp(opts.ip) : null,
    expiresAt: new Date(Date.now() + parseExpiresInMs(env.JWT_EXPIRES_IN)),
  });
  return { access, csrf: generateCsrfToken(), familyId };
}

// `JWT_EXPIRES_IN` is the literal or seconds-string used by `setExpirationTime`.
// Decode it once so the session row mirrors the JWT lifetime.
function parseExpiresInMs(spec: string): number {
  const m = /^(\d+)([smhdw])?$/.exec(spec);
  if (!m) return 15 * 60 * 1000; // safe default = 15 min (matches the documented default)
  const n = Number(m[1]);
  const unit = m[2] ?? 's';
  const factor =
    unit === 's' ? 1_000 :
    unit === 'm' ? 60_000 :
    unit === 'h' ? 3_600_000 :
    unit === 'd' ? 86_400_000 :
    604_800_000; // w
  return n * factor;
}

// ── Verification email send (also used by resendVerification) ────────────────
async function issueAndSendVerification(
  ctx: RequestContext,
  beneficiary: Pick<PortalAuthBeneficiary, 'id' | 'email' | 'firstName' | 'preferredLanguage'>,
): Promise<void> {
  await invalidateEmailVerifications(ctx.prisma, beneficiary.id);
  const code = generateVerificationCode();
  const expiresAt = new Date(Date.now() + VERIFY_TTL_HOURS * 60 * 60 * 1000);
  await createEmailVerification(ctx.prisma, beneficiary.id, sha256(code), expiresAt);

  if (!beneficiary.email) return;
  const verifyUrl = `${env.NEXT_PUBLIC_APP_URL}/portal/verify-email?token=${code}&email=${encodeURIComponent(beneficiary.email)}`;
  const mail = renderPortalVerifyEmail({
    firstName: beneficiary.firstName,
    verifyUrl,
    code,
    expiresHours: VERIFY_TTL_HOURS,
    locale: toLocale(beneficiary.preferredLanguage),
  });
  try {
    await emailQueue.add('send', { to: beneficiary.email, ...mail });
  } catch (err) {
    ctx.logger.warn({ err, beneficiaryId: beneficiary.id }, 'portal-auth: verify email enqueue failed');
  }
}

// ── 1. Public signup ─────────────────────────────────────────────────────────
export interface SignupResult {
  beneficiaryId: string;
  email: string;
}

export async function signup(ctx: RequestContext, input: PortalSignupInput): Promise<SignupResult> {
  const email = input.email.toLowerCase();
  if (await isEmailTaken(ctx.prisma, email)) throw new ConflictError('EMAIL_TAKEN');
  if (await isUsernameTaken(ctx.prisma, input.username)) throw new ConflictError('USERNAME_TAKEN');

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
  // Default office (spec §9.5): there is no system_settings row yet, so fall
  // back to the first office. Null is tolerated (staff assigns later).
  const officeId = await firstOfficeId(ctx.prisma);

  const created = await createBeneficiarySelfSignup(ctx.prisma, {
    firstName: input.firstName,
    lastName: input.lastName,
    email,
    username: input.username,
    passwordHash,
    preferredLanguage: input.locale,
    officeId,
  });

  await issueAndSendVerification(ctx, {
    id: created.id,
    email,
    firstName: input.firstName,
    preferredLanguage: input.locale,
  });
  await audit(ctx, created.id, 'portal_signup');
  return { beneficiaryId: created.id, email };
}

// ── 2. Signup with invitation ─────────────────────────────────────────────────
export interface InvitedSignupResult {
  beneficiaryId: string;
  session: PortalSession;
}

// Consumes the one-time code, binds username+password, marks emailVerified, and
// returns a session — the caller redirects to onboarding (onboardingCompletedAt
// is reset to null in the repository).
export async function signupWithInvitation(
  ctx: RequestContext,
  input: PortalSignupInvitedInput,
  meta: { userAgent: string; ip: string },
): Promise<InvitedSignupResult> {
  const invitation = await findActiveInvitationByHash(ctx.prisma, sha256(input.invitationCode));
  if (!invitation) throw new BadRequestError('INVALID_TOKEN');

  if (await isUsernameTaken(ctx.prisma, input.username)) throw new ConflictError('USERNAME_TAKEN');

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
  await ctx.prisma.$transaction(async (tx) => {
    await consumeInvitation(tx, {
      invitationId: invitation.id,
      beneficiaryId: invitation.beneficiaryId,
      username: input.username,
      passwordHash,
    });
  });

  await audit(ctx, invitation.beneficiaryId, 'portal_signup_invited');
  const beneficiary = await findById(ctx.prisma, invitation.beneficiaryId);
  if (!beneficiary) throw new BadRequestError('INVALID_TOKEN');
  return {
    beneficiaryId: beneficiary.id,
    session: await issueSession(ctx, beneficiary, meta),
  };
}

// ── 3. Verify email ────────────────────────────────────────────────────────────
export async function verifyEmail(ctx: RequestContext, token: string): Promise<void> {
  const record = await findActiveEmailVerification(ctx.prisma, sha256(token));
  if (!record) throw new BadRequestError('EXPIRED_TOKEN');
  await ctx.prisma.$transaction(async (tx) => {
    await consumeEmailVerification(tx, record.id, record.beneficiaryId);
  });
  await audit(ctx, record.beneficiaryId, 'portal_email_verified');
}

// ── 4. Resend verification (enumeration-safe: always resolves) ────────────────
export async function resendVerification(ctx: RequestContext, email: string): Promise<void> {
  const beneficiary = await findByUsernameOrEmail(ctx.prisma, email.toLowerCase());
  // Silent no-op if unknown or already verified — never reveal which.
  if (!beneficiary || beneficiary.emailVerified) return;
  await issueAndSendVerification(ctx, beneficiary);
}

// ── 5. Login ──────────────────────────────────────────────────────────────────
export interface LoginResult {
  beneficiaryId: string;
  onboardingCompleted: boolean;
  session: PortalSession;
}

// Check order is fixed by spec §4.3:
//   exists → INVALID_CREDENTIALS
//   password → INVALID_CREDENTIALS (+ lockout counter)
//   emailVerified → EMAIL_NOT_VERIFIED
//   status active → ACCOUNT_SUSPENDED
//   lockedUntil → ACCOUNT_LOCKED
//   consent → CONSENT_REQUIRED
export async function login(
  ctx: RequestContext,
  input: PortalLoginInput,
  meta: { userAgent: string; ip: string },
): Promise<LoginResult> {
  const beneficiary = await findByUsernameOrEmail(ctx.prisma, input.usernameOrEmail);
  if (!beneficiary || !beneficiary.password) {
    throw new UnauthorizedError('INVALID_CREDENTIALS');
  }

  // Lockout is checked BEFORE the password compare so a locked account can't be
  // probed, but AFTER existence so we don't leak which usernames exist.
  if (isLocked(beneficiary)) throw new ForbiddenError('ACCOUNT_LOCKED');

  const ok = await bcrypt.compare(input.password, beneficiary.password);
  if (!ok) {
    const result = await registerFailedLogin(ctx, beneficiary);
    if (result.locked) throw new ForbiddenError('ACCOUNT_LOCKED');
    throw new UnauthorizedError('INVALID_CREDENTIALS');
  }

  if (!beneficiary.emailVerified) throw new ForbiddenError('EMAIL_NOT_VERIFIED');
  if (beneficiary.status !== 'active') throw new ForbiddenError('ACCOUNT_SUSPENDED');
  if (!(await beneficiaryConsentSatisfied(ctx.prisma, beneficiary.id))) {
    throw new ForbiddenError('CONSENT_REQUIRED');
  }

  await recordLogin(ctx.prisma, beneficiary.id);
  await audit(ctx, beneficiary.id, 'portal_login');

  // sessionVersion is unchanged by login; the in-memory value is current.
  return {
    beneficiaryId: beneficiary.id,
    onboardingCompleted: beneficiary.onboardingCompletedAt !== null,
    session: await issueSession(ctx, beneficiary, meta),
  };
}

// ── 6. Forgot password (always resolves — enumeration-safe) ───────────────────
export async function forgotPassword(ctx: RequestContext, email: string): Promise<void> {
  const beneficiary = await findByUsernameOrEmail(ctx.prisma, email.toLowerCase());
  if (!beneficiary || !beneficiary.email) return;

  const rawToken = crypto.randomBytes(32).toString('hex'); // 64 chars
  const expiresAt = new Date(Date.now() + RESET_TTL_MINUTES * 60 * 1000);
  await createPasswordReset(ctx.prisma, beneficiary.id, sha256(rawToken), expiresAt);

  const resetUrl = `${env.NEXT_PUBLIC_APP_URL}/portal/reset-password?token=${rawToken}`;
  const mail = renderPortalResetPassword({
    firstName: beneficiary.firstName,
    resetUrl,
    expiresMinutes: RESET_TTL_MINUTES,
    requestIp: ctx.ip,
    locale: toLocale(beneficiary.preferredLanguage),
  });
  try {
    await emailQueue.add('send', { to: beneficiary.email, ...mail });
  } catch (err) {
    ctx.logger.warn({ err, beneficiaryId: beneficiary.id }, 'portal-auth: reset email enqueue failed');
  }
  await audit(ctx, beneficiary.id, 'portal_forgot_password');
}

// ── 7. Reset password (bumps sessionVersion → invalidates active tokens) ───────
export async function resetPassword(
  ctx: RequestContext,
  rawToken: string,
  newPassword: string,
): Promise<void> {
  const record = await findActivePasswordReset(ctx.prisma, sha256(rawToken));
  if (!record) throw new BadRequestError('EXPIRED_TOKEN');

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
  await ctx.prisma.$transaction(async (tx) => {
    await consumePasswordReset(tx, record.id, record.beneficiaryId, passwordHash);
  });
  await audit(ctx, record.beneficiaryId, 'portal_reset_password');
}

// ── 8. Change password (authenticated; bumps sessionVersion) ──────────────────
// beneficiaryId comes from the JWT (caller passes claims.beneficiaryId), never
// from the body. Returns a fresh session so the current device stays signed in
// at the new watermark while every other session is invalidated.
export async function changePassword(
  ctx: RequestContext,
  beneficiaryId: string,
  currentPassword: string,
  newPassword: string,
  meta: { userAgent: string; ip: string },
): Promise<PortalSession> {
  const beneficiary = await findById(ctx.prisma, beneficiaryId);
  if (!beneficiary || !beneficiary.password) throw new UnauthorizedError('INVALID_CREDENTIALS');

  const ok = await bcrypt.compare(currentPassword, beneficiary.password);
  if (!ok) throw new BadRequestError('INVALID_CREDENTIALS');

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
  await setPasswordAndBumpSession(ctx.prisma, beneficiaryId, passwordHash);
  await audit(ctx, beneficiaryId, 'change_password', beneficiaryId);

  // Re-read to mint a token at the bumped sessionVersion.
  const refreshed = await findById(ctx.prisma, beneficiaryId);
  if (!refreshed) throw new UnauthorizedError('INVALID_CREDENTIALS');
  return issueSession(ctx, refreshed, meta);
}
