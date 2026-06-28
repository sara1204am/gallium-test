import type { ConsentAudience } from '@prisma/client';
import DOMPurify from 'isomorphic-dompurify';
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError, ConflictError } from '../http/errors';
import { enforce } from '../auth/acl';
import {
  type AcceptanceFilters,
  type SubjectType,
  addTranslation,
  bumpAgreement,
  createAgreement,
  deleteTranslation,
  findActiveStaffAgreement,
  findAgreementById,
  listAcceptances,
  listAgreements,
  listAllAcceptances,
  listPendingStaff,
  listPendingSubjects,
  recordAcceptance,
  setAgreementActive,
  setDefaultTranslation,
} from '../repositories/consent.repository';

// Server-side HTML allow-list — mirrors components/consent/lib.ts (which is a
// client-only module: it's imported by the 'use client' consent UI). The
// server layer must not import client modules, so the allow-list is duplicated
// here. WYSIWYG/AI HTML is persisted, so it must be sanitized on write, not
// only on render.
const ALLOWED_TAGS = ['h1', 'h2', 'h3', 'p', 'ul', 'ol', 'li', 'strong', 'em', 'b', 'i', 'a', 'br'];
const ALLOWED_ATTR = ['href', 'target', 'rel'];

function sanitizeContent(raw: string | undefined): string {
  return DOMPurify.sanitize(raw ?? '', { ALLOWED_TAGS, ALLOWED_ATTR });
}

async function requireConsentRead(ctx: RequestContext): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'consent:*', 'read'))) throw new ForbiddenError('forbidden');
}

async function requireConsentWrite(ctx: RequestContext): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'consent:*', 'write'))) throw new ForbiddenError('forbidden');
}

export async function listAgreementsService(ctx: RequestContext, audience?: ConsentAudience) {
  await requireConsentRead(ctx);
  return listAgreements(ctx.prisma, audience);
}

export async function getAgreementService(ctx: RequestContext, id: string) {
  await requireConsentRead(ctx);
  const ag = await findAgreementById(ctx.prisma, id);
  if (!ag) throw new NotFoundError('consent_not_found');
  return ag;
}

export async function createAgreementService(
  ctx: RequestContext,
  data: { versionId: string; audience: ConsentAudience; expiresAt?: string | null },
) {
  await requireConsentWrite(ctx);
  return createAgreement(ctx.prisma, {
    versionId: data.versionId,
    audience: data.audience,
    expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
    createdById: ctx.user?.id ?? '',
  });
}

export async function setAgreementActiveService(
  ctx: RequestContext,
  id: string,
  isActive: boolean,
) {
  await requireConsentWrite(ctx);
  const ag = await findAgreementById(ctx.prisma, id);
  if (!ag) throw new NotFoundError('consent_not_found');
  if (isActive && ag.translations.length === 0) {
    throw new ConflictError('no_translations');
  }
  await setAgreementActive(ctx.prisma, id, ag.audience, isActive);
  return findAgreementById(ctx.prisma, id);
}

export async function bumpAgreementService(ctx: RequestContext, id: string) {
  await requireConsentWrite(ctx);
  const child = await bumpAgreement(ctx.prisma, id);
  if (!child) throw new NotFoundError('consent_not_found');
  return child;
}

export async function addTranslationService(
  ctx: RequestContext,
  id: string,
  data: { lang: string; defaultLang: boolean; title: string; content: string },
) {
  await requireConsentWrite(ctx);
  const ag = await findAgreementById(ctx.prisma, id);
  if (!ag) throw new NotFoundError('consent_not_found');
  const content = sanitizeContent(data.content);
  return addTranslation(ctx.prisma, { agreementId: id, ...data, content });
}

export async function setDefaultTranslationService(
  ctx: RequestContext,
  id: string,
  translationId: string,
) {
  await requireConsentWrite(ctx);
  const ag = await findAgreementById(ctx.prisma, id);
  if (!ag) throw new NotFoundError('consent_not_found');
  if (!ag.translations.some((t) => t.id === translationId)) {
    throw new NotFoundError('translation_not_found');
  }
  await setDefaultTranslation(ctx.prisma, id, translationId);
  return findAgreementById(ctx.prisma, id);
}

export async function deleteTranslationService(
  ctx: RequestContext,
  id: string,
  translationId: string,
) {
  await requireConsentWrite(ctx);
  const ag = await findAgreementById(ctx.prisma, id);
  if (!ag) throw new NotFoundError('consent_not_found');
  if (!ag.translations.some((t) => t.id === translationId)) {
    throw new NotFoundError('translation_not_found');
  }
  await deleteTranslation(ctx.prisma, translationId);
}

// Public acceptance — only allowed against an active agreement, bound to a
// translation that belongs to it.
export async function recordAcceptanceService(
  ctx: RequestContext,
  id: string,
  data: { subjectType: SubjectType; subjectId: string; translationId: string },
) {
  const ag = await findAgreementById(ctx.prisma, id);
  if (!ag?.isActive) throw new NotFoundError('consent_not_found');
  const translation = ag.translations.find((t) => t.id === data.translationId);
  if (!translation) throw new NotFoundError('translation_not_found');
  return recordAcceptance(ctx.prisma, {
    agreementId: id,
    translationId: data.translationId,
    subjectType: data.subjectType,
    subjectId: data.subjectId,
    ip: ctx.ip,
  });
}

// Authenticated staff gate — idempotent accept of the active staff agreement.
export async function acceptActiveStaffConsentService(ctx: RequestContext) {
  const userId = ctx.user?.id;
  if (!userId) throw new ForbiddenError('forbidden');
  const ag = await findActiveStaffAgreement(ctx.prisma);
  const translation = ag?.translations.find((t) => t.defaultLang) ?? ag?.translations[0];
  if (!ag || !translation) throw new NotFoundError('consent_not_found');
  const existing = await ctx.prisma.consent_acceptance.findFirst({
    where: { subjectType: 'user', subjectId: userId, agreementId: ag.id },
    select: { id: true },
  });
  if (existing) return existing;
  return recordAcceptance(ctx.prisma, {
    agreementId: ag.id,
    translationId: translation.id,
    subjectType: 'user',
    subjectId: userId,
    ip: ctx.ip,
  });
}

export async function getActiveStaffAgreementService(ctx: RequestContext) {
  return findActiveStaffAgreement(ctx.prisma);
}

interface AcceptanceRowDto {
  id: string;
  subjectType: SubjectType;
  subjectId: string;
  name: string;
  lang: string;
  acceptedAt: Date;
  ip: string | null;
}

type RawAcceptance = {
  id: string;
  subjectType: string;
  subjectId: string;
  acceptedAt: Date;
  ip: string | null;
  translation: { lang: string };
};

// Resolve subject display names in batch (users + beneficiaries) for a page of rows.
async function enrichAcceptances(
  ctx: RequestContext,
  rows: RawAcceptance[],
): Promise<AcceptanceRowDto[]> {
  const userIds = rows.filter((r) => r.subjectType === 'user').map((r) => r.subjectId);
  const benIds = rows.filter((r) => r.subjectType === 'beneficiary').map((r) => r.subjectId);
  const [users, bens] = await Promise.all([
    userIds.length
      ? ctx.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, firstName: true, lastName: true, email: true },
        })
      : Promise.resolve([]),
    benIds.length
      ? ctx.prisma.beneficiary.findMany({
          where: { id: { in: benIds } },
          select: { id: true, firstName: true, lastName: true },
        })
      : Promise.resolve([]),
  ]);
  const fullName = (f: string | null, l: string | null, fallback: string) =>
    [f, l].filter(Boolean).join(' ').trim() || fallback;
  const nameById = new Map<string, string>();
  for (const u of users) nameById.set(u.id, fullName(u.firstName, u.lastName, u.email ?? u.id));
  for (const b of bens) nameById.set(b.id, fullName(b.firstName, b.lastName, b.id));
  return rows.map((r) => ({
    id: r.id,
    subjectType: r.subjectType as SubjectType,
    subjectId: r.subjectId,
    name: nameById.get(r.subjectId) ?? r.subjectId,
    lang: r.translation.lang,
    acceptedAt: r.acceptedAt,
    ip: r.ip,
  }));
}

function parseAcceptanceFilters(opts: {
  subjectType?: SubjectType;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
}): AcceptanceFilters {
  return {
    subjectType: opts.subjectType,
    dateFrom: opts.dateFrom ? new Date(opts.dateFrom) : undefined,
    dateTo: opts.dateTo ? new Date(opts.dateTo) : undefined,
    search: opts.search,
  };
}

export async function listAcceptancesService(
  ctx: RequestContext,
  id: string,
  opts: {
    subjectType?: SubjectType;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
    limit: number;
    cursor?: string;
  },
) {
  await requireConsentRead(ctx);
  const ag = await findAgreementById(ctx.prisma, id);
  if (!ag) throw new NotFoundError('consent_not_found');
  const { rows, nextCursor } = await listAcceptances(ctx.prisma, id, {
    ...parseAcceptanceFilters(opts),
    limit: opts.limit,
    cursor: opts.cursor,
  });
  return { rows: await enrichAcceptances(ctx, rows), nextCursor };
}

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export async function exportAcceptancesService(
  ctx: RequestContext,
  id: string,
  opts: { subjectType?: SubjectType; dateFrom?: string; dateTo?: string; search?: string },
): Promise<{ versionId: string; csv: string }> {
  await requireConsentRead(ctx);
  const ag = await findAgreementById(ctx.prisma, id);
  if (!ag) throw new NotFoundError('consent_not_found');
  const rows = await listAllAcceptances(ctx.prisma, id, parseAcceptanceFilters(opts));
  const enriched = await enrichAcceptances(ctx, rows);
  const header = ['subjectType', 'subjectId', 'name', 'language', 'acceptedAt', 'ip'];
  const lines = [header.join(',')];
  for (const r of enriched) {
    lines.push(
      [
        r.subjectType,
        r.subjectId,
        csvCell(r.name),
        r.lang,
        r.acceptedAt.toISOString(),
        r.ip ?? '',
      ].join(','),
    );
  }
  return { versionId: ag.versionId, csv: lines.join('\n') };
}

export interface PendingRowDto {
  id: string;
  name: string;
  type: SubjectType;
  role?: string;
  email?: string;
  office?: string;
}

export async function listPendingService(
  ctx: RequestContext,
  id: string,
): Promise<PendingRowDto[]> {
  await requireConsentRead(ctx);
  const ag = await findAgreementById(ctx.prisma, id);
  if (!ag) throw new NotFoundError('consent_not_found');
  if (!ag.isActive) return [];
  const fullName = (f: string | null, l: string | null, fallback: string) =>
    [f, l].filter(Boolean).join(' ').trim() || fallback;
  if (ag.audience === 'staff') {
    const users = await listPendingStaff(ctx.prisma, id);
    return users.map((u) => ({
      id: u.id,
      name: fullName(u.firstName, u.lastName, u.email ?? u.id),
      type: 'user' as const,
      role: u.roleMapping[0]?.role?.name ?? undefined,
      email: u.email ?? undefined,
    }));
  }
  const bens = await listPendingSubjects(ctx.prisma, id);
  return bens.map((b) => ({
    id: b.id,
    name: fullName(b.firstName, b.lastName, b.id),
    type: 'beneficiary' as const,
    office: b.office?.name ?? undefined,
  }));
}
