// Portal v2 — staff-side portal management service.
//
// All functions are called from admin API routes authenticated with `withAuth`
// (staff JWT). The beneficiaryId always comes from the URL params — never from
// the request body — to prevent IDOR.
//
// Security invariants:
//   - Invitation codes are random (32 bytes), sha256-hashed before storage.
//   - Temporary passwords are random (16 bytes), bcrypt cost 12 before storage.
//   - Raw tokens never persist; only sha256(token) goes to the DB.
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import type { RequestContext } from '../http/context';
import { NotFoundError, ConflictError } from '../http/errors';
import { emailQueue } from '../queues/email.queue';
import { renderPortalCredentials } from '../mailer/templates/portal-credentials';
import { renderPortalInvitation } from '../mailer/templates/portal-invitation';
import { env } from '../env';
import type { PortalLocale } from '@ga10/shared';
import { PORTAL_LOCALES } from '@ga10/shared';

const BCRYPT_COST = 12;
const INVITATION_TTL_DAYS = 7;

// ── Helpers ────────────────────────────────────────────────────────────────

function sha256(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function toLocale(value: string | null | undefined): PortalLocale {
  return (PORTAL_LOCALES as readonly string[]).includes(value ?? '')
    ? (value as PortalLocale)
    : 'en';
}

// Portal auth columns needed for staff status read.
const PORTAL_STATUS_SELECT = {
  id: true,
  email: true,
  username: true,
  firstName: true,
  lastName: true,
  status: true,
  emailVerified: true,
  emailVerifiedAt: true,
  lastLoginAt: true,
  onboardingCompletedAt: true,
  lockedUntil: true,
  sessionVersion: true,
  password: true,
  preferredLanguage: true,
} as const;

// ── Status ─────────────────────────────────────────────────────────────────

export interface PortalAccountStatus {
  hasAccount: boolean;
  emailVerified: boolean | null;
  lastLoginAt: Date | null;
  onboardingCompletedAt: Date | null;
  lockedUntil: Date | null;
  sessionVersion: number;
  invitations: Array<{
    id: string;
    email: string;
    createdAt: Date;
    expiresAt: Date;
    consumedAt: Date | null;
    revokedAt: Date | null;
    status: 'pending' | 'used' | 'expired' | 'revoked';
  }>;
}

export async function getPortalAccountStatus(
  ctx: RequestContext,
  beneficiaryId: string,
): Promise<PortalAccountStatus> {
  const row = await ctx.prisma.beneficiary.findFirst({
    where: { id: beneficiaryId, softDelete: false },
    select: PORTAL_STATUS_SELECT,
  });
  if (!row) throw new NotFoundError();

  const invitations = await ctx.prisma.portal_invitation.findMany({
    where: { beneficiaryId },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: {
      id: true,
      email: true,
      createdAt: true,
      expiresAt: true,
      consumedAt: true,
      revokedAt: true,
    },
  });

  const now = new Date();
  const mapped = invitations.map((inv) => {
    let status: 'pending' | 'used' | 'expired' | 'revoked';
    if (inv.revokedAt) status = 'revoked';
    else if (inv.consumedAt) status = 'used';
    else if (inv.expiresAt < now) status = 'expired';
    else status = 'pending';
    return { ...inv, status };
  });

  return {
    hasAccount: !!row.password,
    emailVerified: row.emailVerified ?? false,
    lastLoginAt: row.lastLoginAt,
    onboardingCompletedAt: row.onboardingCompletedAt,
    lockedUntil: row.lockedUntil,
    sessionVersion: row.sessionVersion,
    invitations: mapped,
  };
}

// ── Create portal account (staff) ─────────────────────────────────────────
// Creates credentials directly (no invitation flow). The beneficiary gets a
// temporary password; email is sent with credentials. Email is marked verified
// because staff confirmed the address.

export interface CreatePortalAccountInput {
  username: string;
  sendCredentialsTo: string;
}

export async function createPortalAccount(
  ctx: RequestContext,
  beneficiaryId: string,
  input: CreatePortalAccountInput,
): Promise<void> {
  const row = await ctx.prisma.beneficiary.findFirst({
    where: { id: beneficiaryId, softDelete: false },
    select: { id: true, firstName: true, password: true, preferredLanguage: true },
  });
  if (!row) throw new NotFoundError();
  if (row.password) throw new ConflictError('account_already_exists');

  const temporaryPassword = crypto.randomBytes(12).toString('base64url').slice(0, 16);
  const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_COST);
  const now = new Date();

  await ctx.prisma.beneficiary.update({
    where: { id: beneficiaryId },
    data: {
      username: input.username,
      password: passwordHash,
      emailVerified: true,
      emailVerifiedAt: now,
      passwordChangedAt: now,
      status: 'active',
      updatedAt: Date.now(),
    },
  });

  const locale = toLocale(row.preferredLanguage);
  const loginUrl = `${env.NEXT_PUBLIC_APP_URL}/portal/login`;
  const { subject, text, html } = renderPortalCredentials({
    firstName: row.firstName,
    username: input.username,
    temporaryPassword,
    loginUrl,
    locale,
  });

  await emailQueue.add('portal-credentials', {
    to: input.sendCredentialsTo,
    subject,
    text,
    html,
  });
}

// ── Send portal invitation ─────────────────────────────────────────────────
// Creates a portal_invitation token and queues the invitation email.

export interface SendPortalInvitationInput {
  email: string;
}

export async function sendPortalInvitation(
  ctx: RequestContext,
  beneficiaryId: string,
  input: SendPortalInvitationInput,
): Promise<void> {
  const row = await ctx.prisma.beneficiary.findFirst({
    where: { id: beneficiaryId, softDelete: false },
    select: { id: true, firstName: true, preferredLanguage: true },
  });
  if (!row) throw new NotFoundError();

  const rawCode = crypto.randomBytes(32).toString('hex');
  const codeHash = sha256(rawCode);
  const expiresAt = new Date(Date.now() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await ctx.prisma.portal_invitation.create({
    data: {
      beneficiaryId,
      codeHash,
      email: input.email,
      expiresAt,
      createdById: ctx.user?.id ?? null,
    },
  });

  const locale = toLocale(row.preferredLanguage);
  const signupUrl = `${env.NEXT_PUBLIC_APP_URL}/portal/signup?invitation=${rawCode}`;
  const { subject, text, html } = renderPortalInvitation({
    firstName: row.firstName,
    signupUrl,
    expiresDays: INVITATION_TTL_DAYS,
    locale,
  });

  await emailQueue.add('portal-invitation', {
    to: input.email,
    subject,
    text,
    html,
  });
}

// ── Bulk invitations ───────────────────────────────────────────────────────
// Processes in batches of 5 (manual, no p-limit dependency).

export interface BulkInvitationItem {
  beneficiaryId: string;
  email: string;
}

export interface BulkInvitationResult {
  sent: number;
  failed: number;
  errors: Array<{ id: string; reason: string }>;
}

export async function bulkSendInvitations(
  ctx: RequestContext,
  items: BulkInvitationItem[],
): Promise<BulkInvitationResult> {
  let sent = 0;
  let failed = 0;
  const errors: Array<{ id: string; reason: string }> = [];

  const BATCH_SIZE = 5;
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (item) => {
        try {
          await sendPortalInvitation(ctx, item.beneficiaryId, { email: item.email });
          sent++;
        } catch (e) {
          failed++;
          errors.push({
            id: item.beneficiaryId,
            reason: e instanceof Error ? e.message : 'unknown',
          });
        }
      }),
    );
  }

  return { sent, failed, errors };
}

// ── Lock / Unlock ──────────────────────────────────────────────────────────

export async function lockPortalAccount(
  ctx: RequestContext,
  beneficiaryId: string,
): Promise<void> {
  const row = await ctx.prisma.beneficiary.findFirst({
    where: { id: beneficiaryId, softDelete: false },
    select: { id: true },
  });
  if (!row) throw new NotFoundError();

  // Lock far in the future (year 9999) — a manual lock that staff must clear.
  const farFuture = new Date('9999-12-31T23:59:59Z');
  await ctx.prisma.beneficiary.update({
    where: { id: beneficiaryId },
    data: { lockedUntil: farFuture, updatedAt: Date.now() },
  });
}

export async function unlockPortalAccount(
  ctx: RequestContext,
  beneficiaryId: string,
): Promise<void> {
  const row = await ctx.prisma.beneficiary.findFirst({
    where: { id: beneficiaryId, softDelete: false },
    select: { id: true },
  });
  if (!row) throw new NotFoundError();

  await ctx.prisma.beneficiary.update({
    where: { id: beneficiaryId },
    data: { lockedUntil: null, failedLoginCount: 0, updatedAt: Date.now() },
  });
}
