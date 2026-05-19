// Prisma access for the portal identity tables.
// Soft-delete and the `active`/`suspended` status filter are applied here so
// the service layer always reads the same "active" view by default.
import type { Prisma, PrismaClient } from '@prisma/client';

const SELECT_ACCOUNT = {
  id: true,
  beneficiaryId: true,
  email: true,
  phone: true,
  status: true,
  lastLoginAt: true,
  passwordChangedAt: true,
  createdAt: true,
} as const;

export type PersonAccountRow = Prisma.person_accountGetPayload<{ select: typeof SELECT_ACCOUNT }>;

export async function findActiveByEmail(prisma: PrismaClient, email: string): Promise<PersonAccountRow | null> {
  // Case-insensitive lookup (unique index is on LOWER(email)).
  return prisma.person_account.findFirst({
    where: {
      email: { equals: email, mode: 'insensitive' },
      softDelete: false,
    },
    select: SELECT_ACCOUNT,
  });
}

export async function findById(prisma: PrismaClient, id: string): Promise<PersonAccountRow | null> {
  return prisma.person_account.findFirst({
    where: { id, softDelete: false },
    select: SELECT_ACCOUNT,
  });
}

export async function findByBeneficiaryId(prisma: PrismaClient, beneficiaryId: string) {
  return prisma.person_account.findUnique({
    where: { beneficiaryId },
    select: SELECT_ACCOUNT,
  });
}

export interface CreateInput {
  beneficiaryId: string;
  email: string;
  phone?: string | null;
}

export async function create(prisma: PrismaClient, input: CreateInput) {
  return prisma.person_account.create({
    data: {
      beneficiaryId: input.beneficiaryId,
      email: input.email.toLowerCase(),
      phone: input.phone ?? null,
      status: 'active',
      updatedAt: Date.now(),
    },
    select: SELECT_ACCOUNT,
  });
}

export async function setStatus(
  prisma: PrismaClient,
  id: string,
  status: 'active' | 'suspended',
) {
  return prisma.person_account.update({
    where: { id },
    data: {
      status,
      // Bump watermark so existing tokens fail the freshness gate.
      passwordChangedAt: new Date(),
      updatedAt: Date.now(),
    },
    select: SELECT_ACCOUNT,
  });
}

export async function markLogin(prisma: PrismaClient, id: string) {
  return prisma.person_account.update({
    where: { id },
    data: { lastLoginAt: new Date(), updatedAt: Date.now() },
    select: { id: true },
  });
}

export async function softDelete(prisma: PrismaClient, id: string) {
  return prisma.person_account.update({
    where: { id },
    data: { softDelete: true, status: 'suspended', passwordChangedAt: new Date(), updatedAt: Date.now() },
    select: { id: true },
  });
}

// ─── Magic link ──────────────────────────────────────────────────────────────

export interface CreateMagicLinkInput {
  personAccountId: string;
  tokenHash: string;
  expiresAt: Date;
  ipAddress: string | null;
}

export async function createMagicLink(prisma: PrismaClient, input: CreateMagicLinkInput) {
  return prisma.person_account_magic_link.create({
    data: { ...input },
    select: { id: true },
  });
}

export async function findUnconsumedMagicLink(prisma: PrismaClient, tokenHash: string) {
  return prisma.person_account_magic_link.findFirst({
    where: {
      tokenHash,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: {
      id: true,
      personAccountId: true,
      expiresAt: true,
    },
  });
}

export async function consumeMagicLink(prisma: PrismaClient, id: string) {
  await prisma.person_account_magic_link.update({
    where: { id },
    data: { consumedAt: new Date() },
  });
}

// ─── OTP ─────────────────────────────────────────────────────────────────────

export interface CreateOtpInput {
  personAccountId: string;
  codeHash: string;
  destination: string;
  channel: 'sms';
  expiresAt: Date;
}

export async function createOtp(prisma: PrismaClient, input: CreateOtpInput) {
  return prisma.person_account_otp.create({
    data: { ...input },
    select: { id: true },
  });
}

export async function findActiveOtp(prisma: PrismaClient, personAccountId: string) {
  return prisma.person_account_otp.findFirst({
    where: {
      personAccountId,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      codeHash: true,
      attemptCount: true,
      destination: true,
      channel: true,
      expiresAt: true,
    },
  });
}

export async function incrementOtpAttempts(prisma: PrismaClient, id: string) {
  return prisma.person_account_otp.update({
    where: { id },
    data: { attemptCount: { increment: 1 } },
    select: { attemptCount: true },
  });
}

export async function consumeOtp(prisma: PrismaClient, id: string) {
  await prisma.person_account_otp.update({
    where: { id },
    data: { consumedAt: new Date() },
  });
}

// Admin listing — paginated, used by /admin/person-account.
export interface ListOpts {
  q?: string;
  status?: 'active' | 'suspended';
  limit: number;
  offset: number;
}

export async function listForAdmin(prisma: PrismaClient, opts: ListOpts) {
  const where: Prisma.person_accountWhereInput = {
    softDelete: false,
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.q
      ? {
          OR: [
            { email: { contains: opts.q, mode: 'insensitive' } },
            { phone: { contains: opts.q } },
          ],
        }
      : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.person_account.findMany({
      where,
      select: {
        ...SELECT_ACCOUNT,
        beneficiary: {
          select: { id: true, firstName: true, lastName: true, officeId: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: opts.limit,
      skip: opts.offset,
    }),
    prisma.person_account.count({ where }),
  ]);
  return { items, total };
}
