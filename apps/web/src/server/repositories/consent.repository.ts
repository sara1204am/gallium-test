import type { PrismaClient } from '@prisma/client';

// List view: skip `content` (potentially large HTML) — only metadata needed for the table.
const AGREEMENT_LIST_INCLUDE = {
  translations: { select: { id: true, lang: true, defaultLang: true, title: true } },
  _count: { select: { acceptances: true } },
  createdBy: { select: { id: true, firstName: true, lastName: true } },
} as const;

// Detail / create: full translation content required for the editor.
const AGREEMENT_DETAIL_INCLUDE = {
  translations: true,
  _count: { select: { acceptances: true } },
  createdBy: { select: { id: true, firstName: true, lastName: true } },
} as const;

export async function listAgreements(prisma: PrismaClient) {
  return prisma.subject_consent_agreement.findMany({
    include: AGREEMENT_LIST_INCLUDE,
    orderBy: { createdAt: 'desc' },
  });
}

export async function findAgreementById(prisma: PrismaClient, id: string) {
  return prisma.subject_consent_agreement.findUnique({
    where: { id },
    include: AGREEMENT_DETAIL_INCLUDE,
  });
}

export async function createAgreement(
  prisma: PrismaClient,
  data: { versionId: string; userId: string },
) {
  return prisma.subject_consent_agreement.create({
    data: { versionId: data.versionId, userId: data.userId, isActive: false },
    include: AGREEMENT_DETAIL_INCLUDE,
  });
}

export async function setAgreementActive(
  prisma: PrismaClient,
  id: string,
  isActive: boolean,
): Promise<void> {
  if (isActive) {
    await prisma.subject_consent_agreement.updateMany({
      where: { isActive: true },
      data: { isActive: false },
    });
  }
  await prisma.subject_consent_agreement.update({
    where: { id },
    data: { isActive },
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
  if (data.defaultLang) {
    await prisma.subject_consent_translation.updateMany({
      where: { agreementId: data.agreementId, defaultLang: true },
      data: { defaultLang: false },
    });
  }
  return prisma.subject_consent_translation.upsert({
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
}

export async function recordAcceptance(
  prisma: PrismaClient,
  data: {
    subjectId: string;
    model: string;
    agreementId: string;
    translationId: string;
    ip?: string;
  },
) {
  return prisma.subject_consent_acceptance.create({
    data: {
      subjectId: data.subjectId,
      model: data.model,
      agreementId: data.agreementId,
      translationId: data.translationId,
      ip: data.ip ?? null,
    },
  });
}

export async function listAcceptances(
  prisma: PrismaClient,
  agreementId: string,
  opts: { limit: number; cursor?: string },
) {
  const rows = await prisma.subject_consent_acceptance.findMany({
    where: { agreementId },
    orderBy: { acceptedAt: 'desc' },
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return { rows: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
}
