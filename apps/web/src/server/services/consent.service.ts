import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError, ConflictError } from '../http/errors';
import { enforce } from '../auth/acl';
import {
  listAgreements,
  findAgreementById,
  createAgreement,
  setAgreementActive,
  addTranslation,
  recordAcceptance,
  listAcceptances,
} from '../repositories/consent.repository';

async function requireConsentRead(ctx: RequestContext): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'consent:*', 'read'))) throw new ForbiddenError('forbidden');
}

async function requireConsentWrite(ctx: RequestContext): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'consent:*', 'write'))) throw new ForbiddenError('forbidden');
}

export async function listAgreementsService(ctx: RequestContext) {
  await requireConsentRead(ctx);
  return listAgreements(ctx.prisma);
}

export async function getAgreementService(ctx: RequestContext, id: string) {
  await requireConsentRead(ctx);
  const ag = await findAgreementById(ctx.prisma, id);
  if (!ag) throw new NotFoundError('consent_not_found');
  return ag;
}

export async function createAgreementService(
  ctx: RequestContext,
  data: { versionId: string },
) {
  await requireConsentWrite(ctx);
  return createAgreement(ctx.prisma, { versionId: data.versionId, userId: ctx.user?.id ?? '' });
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
  await setAgreementActive(ctx.prisma, id, isActive);
  return findAgreementById(ctx.prisma, id);
}

export async function addTranslationService(
  ctx: RequestContext,
  id: string,
  data: { lang: string; defaultLang: boolean; title: string; content: string },
) {
  await requireConsentWrite(ctx);
  const ag = await findAgreementById(ctx.prisma, id);
  if (!ag) throw new NotFoundError('consent_not_found');
  return addTranslation(ctx.prisma, { agreementId: id, ...data });
}

export async function recordAcceptanceService(
  ctx: RequestContext,
  id: string,
  data: { subjectId: string; model: string; translationId: string },
) {
  const ag = await findAgreementById(ctx.prisma, id);
  if (!ag?.isActive) throw new NotFoundError('consent_not_found');
  const translation = ag.translations.find((t) => t.id === data.translationId);
  if (!translation) throw new NotFoundError('translation_not_found');
  return recordAcceptance(ctx.prisma, {
    subjectId: data.subjectId,
    model: data.model,
    agreementId: id,
    translationId: data.translationId,
    ip: ctx.ip,
  });
}

export async function listAcceptancesService(
  ctx: RequestContext,
  id: string,
  opts: { limit: number; cursor?: string },
) {
  await requireConsentRead(ctx);
  const ag = await findAgreementById(ctx.prisma, id);
  if (!ag) throw new NotFoundError('consent_not_found');
  return listAcceptances(ctx.prisma, id, opts);
}
