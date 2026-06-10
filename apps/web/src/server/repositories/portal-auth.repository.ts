// Portal v2 auth repository — pure functions over the `beneficiary` auth
// surface and the three token tables (portal_invitation,
// portal_email_verification, portal_password_reset).
//
// The beneficiary IS the portal auth subject (big-bang replacement of the v1
// person_account). All functions take a PrismaClient (or a transaction client)
// first per .claude/rules/prisma.md and filter `softDelete: false`.
import type { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

// Columns the auth/service layer needs. Never select `password` outside the
// login path; here it's required for the bcrypt compare.
const AUTH_SELECT = {
  id: true,
  email: true,
  username: true,
  password: true,
  firstName: true,
  lastName: true,
  status: true,
  emailVerified: true,
  sessionVersion: true,
  failedLoginCount: true,
  lastFailedLoginAt: true,
  lockedUntil: true,
  onboardingCompletedAt: true,
  preferredLanguage: true,
  officeId: true,
} as const;

export type PortalAuthBeneficiary = Prisma.beneficiaryGetPayload<{ select: typeof AUTH_SELECT }>;

// ── Lookups ────────────────────────────────────────────────────────────────
// Username/email matching is case-insensitive on email (stored lowercased) and
// exact on username. A soft-deleted beneficiary never resolves.
export async function findByUsernameOrEmail(
  db: Db,
  usernameOrEmail: string,
): Promise<PortalAuthBeneficiary | null> {
  const value = usernameOrEmail.trim();
  return db.beneficiary.findFirst({
    where: {
      softDelete: false,
      OR: [{ username: value }, { email: value.toLowerCase() }],
    },
    select: AUTH_SELECT,
  });
}

export async function findById(db: Db, id: string): Promise<PortalAuthBeneficiary | null> {
  return db.beneficiary.findFirst({
    where: { id, softDelete: false },
    select: AUTH_SELECT,
  });
}

export async function isEmailTaken(db: Db, email: string): Promise<boolean> {
  const row = await db.beneficiary.findFirst({
    where: { email: email.toLowerCase(), softDelete: false },
    select: { id: true },
  });
  return row !== null;
}

export async function isUsernameTaken(db: Db, username: string): Promise<boolean> {
  const row = await db.beneficiary.findFirst({
    where: { username, softDelete: false },
    select: { id: true },
  });
  return row !== null;
}

// ── Office default (spec §9.5) ──────────────────────────────────────────────
// Self-service signup assigns a default office. There is no `system_settings`
// row in the schema yet, so we fall back to the first (oldest) office. The
// service layer owns the precedence so this stays a pure query.
export async function firstOfficeId(db: Db): Promise<string | null> {
  const row = await db.office.findFirst({
    where: { softDelete: false },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  return row?.id ?? null;
}

// ── Beneficiary creation / mutation ─────────────────────────────────────────
export interface SelfSignupData {
  firstName: string;
  lastName: string;
  email: string;
  username: string;
  passwordHash: string;
  preferredLanguage: string;
  officeId: string | null;
}

// Public signup: a brand-new beneficiary awaiting email verification.
export async function createBeneficiarySelfSignup(
  db: Db,
  data: SelfSignupData,
): Promise<{ id: string }> {
  const row = await db.beneficiary.create({
    data: {
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email.toLowerCase(),
      username: data.username,
      password: data.passwordHash,
      preferredLanguage: data.preferredLanguage,
      officeId: data.officeId,
      status: 'pending_verification',
      emailVerified: false,
      onboardingCompletedAt: null,
      updatedAt: Date.now(),
    },
    select: { id: true },
  });
  return row;
}

// ── Invitations ─────────────────────────────────────────────────────────────
export async function findActiveInvitationByHash(db: Db, codeHash: string) {
  return db.portal_invitation.findFirst({
    where: {
      codeHash,
      consumedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { id: true, beneficiaryId: true, email: true },
  });
}

export interface ConsumeInvitationData {
  invitationId: string;
  beneficiaryId: string;
  username: string;
  passwordHash: string;
}

// Invited signup: bind credentials to the pre-created beneficiary, mark email
// verified (the invite was sent to a staff-confirmed address), and reset
// onboarding so the wizard runs. Atomic with the invitation consume.
export async function consumeInvitation(db: Db, data: ConsumeInvitationData): Promise<void> {
  const now = new Date();
  await db.portal_invitation.update({
    where: { id: data.invitationId },
    data: { consumedAt: now },
  });
  await db.beneficiary.update({
    where: { id: data.beneficiaryId },
    data: {
      username: data.username,
      password: data.passwordHash,
      emailVerified: true,
      emailVerifiedAt: now,
      status: 'active',
      onboardingCompletedAt: null,
      passwordChangedAt: now,
      updatedAt: Date.now(),
    },
  });
}

// ── Email verification ───────────────────────────────────────────────────────
export async function createEmailVerification(
  db: Db,
  beneficiaryId: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await db.portal_email_verification.create({
    data: { beneficiaryId, tokenHash, expiresAt },
  });
}

export async function findActiveEmailVerification(db: Db, tokenHash: string) {
  return db.portal_email_verification.findFirst({
    where: { tokenHash, consumedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, beneficiaryId: true },
  });
}

// Consume the token AND flip the beneficiary to verified+active, atomically.
export async function consumeEmailVerification(
  db: Db,
  verificationId: string,
  beneficiaryId: string,
): Promise<void> {
  const now = new Date();
  await db.portal_email_verification.update({
    where: { id: verificationId },
    data: { consumedAt: now },
  });
  await db.beneficiary.update({
    where: { id: beneficiaryId },
    data: {
      emailVerified: true,
      emailVerifiedAt: now,
      status: 'active',
      updatedAt: Date.now(),
    },
  });
}

// Invalidate any outstanding verification tokens before issuing a fresh one.
export async function invalidateEmailVerifications(db: Db, beneficiaryId: string): Promise<void> {
  await db.portal_email_verification.updateMany({
    where: { beneficiaryId, consumedAt: null },
    data: { consumedAt: new Date() },
  });
}

// ── Password reset ───────────────────────────────────────────────────────────
export async function createPasswordReset(
  db: Db,
  beneficiaryId: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await db.portal_password_reset.create({
    data: { beneficiaryId, tokenHash, expiresAt },
  });
}

export async function findActivePasswordReset(db: Db, tokenHash: string) {
  return db.portal_password_reset.findFirst({
    where: { tokenHash, consumedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, beneficiaryId: true },
  });
}

// Reset: consume the token, set the new hash, bump sessionVersion +
// passwordChangedAt (invalidates every active JWT), clear lockout. Atomic.
export async function consumePasswordReset(
  db: Db,
  resetId: string,
  beneficiaryId: string,
  passwordHash: string,
): Promise<void> {
  const now = new Date();
  await db.portal_password_reset.update({
    where: { id: resetId },
    data: { consumedAt: now },
  });
  await db.beneficiary.update({
    where: { id: beneficiaryId },
    data: {
      password: passwordHash,
      passwordChangedAt: now,
      sessionVersion: { increment: 1 },
      failedLoginCount: 0,
      lockedUntil: null,
      updatedAt: Date.now(),
    },
  });
}

// ── Session / login bookkeeping ──────────────────────────────────────────────
// Change-password: set the new hash and bump the watermark (closes other
// sessions). The current session re-mints its cookie at the same version.
export async function setPasswordAndBumpSession(
  db: Db,
  beneficiaryId: string,
  passwordHash: string,
): Promise<void> {
  await db.beneficiary.update({
    where: { id: beneficiaryId },
    data: {
      password: passwordHash,
      passwordChangedAt: new Date(),
      sessionVersion: { increment: 1 },
      updatedAt: Date.now(),
    },
  });
}

export async function bumpSessionVersion(db: Db, beneficiaryId: string): Promise<void> {
  await db.beneficiary.update({
    where: { id: beneficiaryId },
    data: { sessionVersion: { increment: 1 }, updatedAt: Date.now() },
  });
}

// Successful login: stamp lastLoginAt and clear the failure counters/lockout.
export async function recordLogin(db: Db, beneficiaryId: string): Promise<void> {
  await db.beneficiary.update({
    where: { id: beneficiaryId },
    data: {
      lastLoginAt: new Date(),
      failedLoginCount: 0,
      lastFailedLoginAt: null,
      lockedUntil: null,
      updatedAt: Date.now(),
    },
  });
}

// Failed login: increment the counter, stamp the timestamp. The lockout
// service reads these to decide whether to set lockedUntil.
export async function recordFailedLogin(
  db: Db,
  beneficiaryId: string,
  failedLoginCount: number,
): Promise<void> {
  await db.beneficiary.update({
    where: { id: beneficiaryId },
    data: {
      failedLoginCount,
      lastFailedLoginAt: new Date(),
      updatedAt: Date.now(),
    },
  });
}

export async function setLockout(db: Db, beneficiaryId: string, lockedUntil: Date): Promise<void> {
  await db.beneficiary.update({
    where: { id: beneficiaryId },
    data: { lockedUntil, updatedAt: Date.now() },
  });
}
