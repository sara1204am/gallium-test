import type { ConsentAudience, Prisma, PrismaClient } from '@prisma/client';

export type SubjectType = 'user' | 'beneficiary';

// List view: skip `content` (potentially large HTML) — only metadata needed for the table.
const AGREEMENT_LIST_INCLUDE = {
  translations: { select: { id: true, lang: true, defaultLang: true, title: true } },
  _count: { select: { acceptances: true } },
  createdBy: { select: { id: true, firstName: true, lastName: true } },
} as const;

// Detail / create: full translation content + version chain required for the editor.
const AGREEMENT_DETAIL_INCLUDE = {
  translations: true,
  parent: { select: { id: true, versionId: true } },
  children: { select: { id: true, versionId: true } },
  _count: { select: { acceptances: true } },
  createdBy: { select: { id: true, firstName: true, lastName: true } },
} as const;

// Increment the trailing numeric suffix of a versionId: "subject-3.0" -> "subject-3.1".
// Falls back to appending ".1" when no trailing number is present.
export function bumpVersionId(versionId: string): string {
  const m = versionId.match(/^(.*?)(\d+)$/);
  if (!m) return `${versionId}.1`;
  return (m[1] ?? '') + String(Number.parseInt(m[2] ?? '0', 10) + 1);
}

export async function listAgreements(prisma: PrismaClient, audience?: ConsentAudience) {
  return prisma.consent_agreement.findMany({
    where: audience ? { audience } : undefined,
    include: AGREEMENT_LIST_INCLUDE,
    // Active first, then newest — matches the prototype list sort.
    orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
  });
}

export async function findAgreementById(prisma: PrismaClient, id: string) {
  return prisma.consent_agreement.findUnique({
    where: { id },
    include: AGREEMENT_DETAIL_INCLUDE,
  });
}

export async function createAgreement(
  prisma: PrismaClient,
  data: {
    versionId: string;
    audience: ConsentAudience;
    expiresAt: Date | null;
    createdById: string;
  },
) {
  return prisma.consent_agreement.create({
    data: {
      versionId: data.versionId,
      audience: data.audience,
      expiresAt: data.expiresAt,
      createdById: data.createdById,
      isActive: false,
    },
    include: AGREEMENT_DETAIL_INCLUDE,
  });
}

// One active per audience: activating deactivates only same-audience siblings.
export async function setAgreementActive(
  prisma: PrismaClient,
  id: string,
  audience: ConsentAudience,
  isActive: boolean,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    if (isActive) {
      await tx.consent_agreement.updateMany({
        where: { audience, isActive: true, id: { not: id } },
        data: { isActive: false },
      });
    }
    await tx.consent_agreement.update({ where: { id }, data: { isActive } });
  });
}

// Versioning by bump: new inactive child, parentId linked, translations copied.
export async function bumpAgreement(prisma: PrismaClient, parentId: string) {
  const parent = await prisma.consent_agreement.findUnique({
    where: { id: parentId },
    include: { translations: true },
  });
  if (!parent) return null;
  return prisma.consent_agreement.create({
    data: {
      versionId: bumpVersionId(parent.versionId),
      audience: parent.audience,
      expiresAt: parent.expiresAt,
      parentId: parent.id,
      createdById: parent.createdById,
      isActive: false,
      translations: {
        create: parent.translations.map((t) => ({
          lang: t.lang,
          defaultLang: t.defaultLang,
          title: t.title,
          content: t.content,
        })),
      },
    },
    include: AGREEMENT_DETAIL_INCLUDE,
  });
}

export async function addTranslation(
  prisma: PrismaClient,
  data: {
    agreementId: string;
    lang: string;
    defaultLang: boolean;
    title: string;
    content: string;
  },
) {
  return prisma.$transaction(async (tx) => {
    if (data.defaultLang) {
      await tx.consent_translation.updateMany({
        where: { agreementId: data.agreementId, defaultLang: true },
        data: { defaultLang: false },
      });
    }
    return tx.consent_translation.upsert({
      where: { agreementId_lang: { agreementId: data.agreementId, lang: data.lang } },
      create: {
        agreementId: data.agreementId,
        lang: data.lang,
        defaultLang: data.defaultLang,
        title: data.title,
        content: data.content,
      },
      update: {
        defaultLang: data.defaultLang,
        title: data.title,
        content: data.content,
      },
    });
  });
}

export async function setDefaultTranslation(
  prisma: PrismaClient,
  agreementId: string,
  translationId: string,
): Promise<void> {
  await prisma.$transaction([
    prisma.consent_translation.updateMany({
      where: { agreementId },
      data: { defaultLang: false },
    }),
    prisma.consent_translation.update({
      where: { id: translationId },
      data: { defaultLang: true },
    }),
  ]);
}

export async function deleteTranslation(
  prisma: PrismaClient,
  translationId: string,
): Promise<void> {
  await prisma.consent_translation.delete({ where: { id: translationId } });
}

export async function recordAcceptance(
  prisma: PrismaClient,
  data: {
    agreementId: string;
    translationId: string;
    subjectType: SubjectType;
    subjectId: string;
    ip?: string | null;
  },
) {
  return prisma.consent_acceptance.create({
    data: {
      agreementId: data.agreementId,
      translationId: data.translationId,
      subjectType: data.subjectType,
      subjectId: data.subjectId,
      ip: data.ip ?? null,
    },
  });
}

export interface AcceptanceFilters {
  subjectType?: SubjectType;
  dateFrom?: Date;
  dateTo?: Date;
  search?: string;
}

function acceptanceWhere(
  agreementId: string,
  filters: AcceptanceFilters,
): Prisma.consent_acceptanceWhereInput {
  return {
    agreementId,
    ...(filters.subjectType ? { subjectType: filters.subjectType } : {}),
    ...(filters.dateFrom || filters.dateTo
      ? {
          acceptedAt: {
            ...(filters.dateFrom ? { gte: filters.dateFrom } : {}),
            ...(filters.dateTo ? { lte: filters.dateTo } : {}),
          },
        }
      : {}),
    ...(filters.search ? { subjectId: { contains: filters.search } } : {}),
  };
}

const ACCEPTANCE_SELECT = {
  id: true,
  subjectType: true,
  subjectId: true,
  agreementId: true,
  translationId: true,
  acceptedAt: true,
  ip: true,
  translation: { select: { lang: true } },
} as const;

export async function listAcceptances(
  prisma: PrismaClient,
  agreementId: string,
  opts: AcceptanceFilters & { limit: number; cursor?: string },
) {
  const rows = await prisma.consent_acceptance.findMany({
    where: acceptanceWhere(agreementId, opts),
    select: ACCEPTANCE_SELECT,
    orderBy: { acceptedAt: 'desc' },
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return { rows: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
}

export async function listAllAcceptances(
  prisma: PrismaClient,
  agreementId: string,
  filters: AcceptanceFilters,
) {
  return prisma.consent_acceptance.findMany({
    where: acceptanceWhere(agreementId, filters),
    select: ACCEPTANCE_SELECT,
    orderBy: { acceptedAt: 'desc' },
  });
}

// Subjects who have NOT accepted this agreement yet.
export async function listPendingStaff(prisma: PrismaClient, agreementId: string) {
  const accepted = await prisma.consent_acceptance.findMany({
    where: { agreementId, subjectType: 'user' },
    select: { subjectId: true },
    distinct: ['subjectId'],
  });
  const acceptedIds = accepted.map((a) => a.subjectId);
  return prisma.user.findMany({
    where: { softDelete: false, id: { notIn: acceptedIds } },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      roleMapping: {
        where: { softDelete: false },
        select: { role: { select: { name: true } } },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function listPendingSubjects(prisma: PrismaClient, agreementId: string) {
  const accepted = await prisma.consent_acceptance.findMany({
    where: { agreementId, subjectType: 'beneficiary' },
    select: { subjectId: true },
    distinct: ['subjectId'],
  });
  const acceptedIds = accepted.map((a) => a.subjectId);
  return prisma.beneficiary.findMany({
    where: { softDelete: false, id: { notIn: acceptedIds } },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      office: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function findActiveStaffAgreement(prisma: PrismaClient) {
  return prisma.consent_agreement.findFirst({
    where: { audience: 'staff', isActive: true },
    include: AGREEMENT_DETAIL_INCLUDE,
  });
}

// Cheap existence check used by `me()` to decide whether a staff consent is
// actually required right now. Avoids loading translations (unlike
// findActiveStaffAgreement) — we only need to know if a gate-able agreement
// exists, so an un-accepted user with no active agreement is NOT trapped.
export async function activeStaffAgreementExists(prisma: PrismaClient): Promise<boolean> {
  const row = await prisma.consent_agreement.findFirst({
    where: { audience: 'staff', isActive: true },
    select: { id: true },
  });
  return row !== null;
}

export async function findActiveAgreement(prisma: PrismaClient, audience: ConsentAudience) {
  return prisma.consent_agreement.findFirst({
    where: { audience, isActive: true },
    include: AGREEMENT_DETAIL_INCLUDE,
  });
}

export async function findUserAcceptance(
  prisma: PrismaClient,
  userId: string,
  agreementId: string,
) {
  return prisma.consent_acceptance.findFirst({
    where: { subjectType: 'user', subjectId: userId, agreementId },
    select: { id: true },
  });
}

// Most recent staff-consent acceptance timestamp for a user, only against the
// currently-active staff agreement. Used by the auth DTO / staff gate.
export async function findStaffConsentAcceptedAt(
  prisma: PrismaClient,
  userId: string,
): Promise<Date | null> {
  const row = await prisma.consent_acceptance.findFirst({
    where: {
      subjectType: 'user',
      subjectId: userId,
      agreement: { audience: 'staff', isActive: true },
    },
    orderBy: { acceptedAt: 'desc' },
    select: { acceptedAt: true },
  });
  return row?.acceptedAt ?? null;
}

// Portal login consent gate (spec §3.1.5 / §4.3): a beneficiary must have
// accepted the currently-active `subject` agreement. Returns true when consent
// is satisfied (no active agreement → nothing to accept → satisfied). Cheap:
// no translation load.
export async function beneficiaryConsentSatisfied(
  prisma: PrismaClient,
  beneficiaryId: string,
): Promise<boolean> {
  const agreement = await prisma.consent_agreement.findFirst({
    where: { audience: 'subject', isActive: true },
    select: { id: true },
  });
  if (!agreement) return true;
  const acceptance = await prisma.consent_acceptance.findFirst({
    where: { subjectType: 'beneficiary', subjectId: beneficiaryId, agreementId: agreement.id },
    select: { id: true },
  });
  return acceptance !== null;
}

// Expiry sweep (worker): deactivate active agreements whose expiry has passed.
export async function deactivateExpired(prisma: PrismaClient, now: Date): Promise<number> {
  const res = await prisma.consent_agreement.updateMany({
    where: { isActive: true, expiresAt: { lt: now } },
    data: { isActive: false },
  });
  return res.count;
}
