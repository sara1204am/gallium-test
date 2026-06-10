// Per-beneficiary alerts (A2/A3). The Alerts detail tab lists alerts bound to
// the beneficiary (entityModel='beneficiary') and creates new ones via the
// existing alert pipeline, with the entity binding injected server-side. Access
// is gated by resolving the parent beneficiary inside the caller's office scope.
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope } from '../auth/office-scope';
import { findBeneficiaryById } from '../repositories/beneficiary.repository';
import { createAlertService } from './alert.service';
import type { AlertCreateDto } from '../http/schemas/alert';

const ENTITY_MODEL = 'beneficiary';

export interface BeneficiaryAlertDto {
  id: string;
  title: string;
  content: string;
  priority: number;
  type: number;
  scheduledAt: string | null;
  sent: boolean;
  createdAt: string;
  recipientCount: number;
}

async function assertBeneficiaryAccess(ctx: RequestContext, beneficiaryId: string, action: 'read' | 'write') {
  if (!(await enforce(ctx.user?.roles ?? [], 'beneficiary:*', action))) {
    throw new ForbiddenError(`beneficiary_${action}_denied`);
  }
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  const beneficiary = await findBeneficiaryById(ctx.prisma, beneficiaryId, { officeIds });
  if (!beneficiary) throw new NotFoundError(`Beneficiary ${beneficiaryId} not found`);
  return beneficiary;
}

export async function listBeneficiaryAlertsService(
  ctx: RequestContext,
  beneficiaryId: string,
): Promise<BeneficiaryAlertDto[]> {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');
  const rows = await ctx.prisma.alert.findMany({
    where: { entityModel: ENTITY_MODEL, entityId: beneficiaryId, softDelete: false },
    select: {
      id: true,
      title: true,
      content: true,
      priority: true,
      type: true,
      scheduledAt: true,
      sent: true,
      createdAt: true,
      _count: { select: { recipients: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    content: r.content,
    priority: r.priority,
    type: r.type,
    scheduledAt: r.scheduledAt ? r.scheduledAt.toISOString() : null,
    sent: r.sent,
    createdAt: r.createdAt.toISOString(),
    recipientCount: r._count.recipients,
  }));
}

export async function createBeneficiaryAlertService(
  ctx: RequestContext,
  beneficiaryId: string,
  input: AlertCreateDto,
  userId: string,
): Promise<{ id: string }> {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  // Force the entity binding regardless of what the client sent.
  const alert = await createAlertService(
    ctx,
    { ...input, entityModel: ENTITY_MODEL, entityId: beneficiaryId },
    userId,
  );
  return { id: alert.id };
}
