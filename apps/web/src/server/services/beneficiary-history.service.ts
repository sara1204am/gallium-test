// Consolidated audit timeline for the beneficiary detail History tab (D7/H1).
//
// A beneficiary's "history" is more than its own `entity_audit_log` rows: notes,
// documents (dms), alerts and form assignments each carry their own audit trail
// keyed by the sub-entity id. This service UNIONs all of them into a single
// reverse-chronological feed, scoped to the caller's offices (a cross-tenant
// beneficiary id resolves to 404, never 403), and resolves each actor's userId
// to a display name so the timeline can show "M. Bauer" instead of a raw uuid.
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope } from '../auth/office-scope';
import { findBeneficiaryById } from '../repositories/beneficiary.repository';

// The audited sub-entities whose trail belongs to the beneficiary's timeline.
// `beneficiary` itself is keyed directly by id; the rest are gathered by their
// own ids (see `collectEntityIds`).
export type HistoryModel =
  | 'beneficiary'
  | 'beneficiary_note'
  | 'dms'
  | 'alert'
  | 'beneficiary_form_assignment';

export interface HistoryActor {
  id: string;
  name: string;
}

export interface HistoryEntryDto {
  id: string;
  model: string;
  entityId: string;
  operation: string;
  userId: string | null;
  actor: HistoryActor | null;
  diffJson: unknown;
  createdAt: string;
}

export interface HistoryPage {
  rows: HistoryEntryDto[];
  nextCursor: string | null;
}

async function assertBeneficiaryAccess(ctx: RequestContext, beneficiaryId: string): Promise<void> {
  if (!(await enforce(ctx.user?.roles ?? [], 'beneficiary:*', 'read'))) {
    throw new ForbiddenError('beneficiary_read_denied');
  }
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  const beneficiary = await findBeneficiaryById(ctx.prisma, beneficiaryId, { officeIds });
  if (!beneficiary) throw new NotFoundError(`Beneficiary ${beneficiaryId} not found`);
}

// Gather the audit-key ids for every sub-entity tied to this beneficiary. Soft-
// deleted rows are intentionally included — a deleted note's "added a note"
// event is still part of the trail.
async function collectEntityIds(ctx: RequestContext, beneficiaryId: string) {
  const [notes, docs, alerts, assignments] = await Promise.all([
    ctx.prisma.beneficiary_note.findMany({ where: { beneficiaryId }, select: { id: true } }),
    ctx.prisma.dms.findMany({ where: { model: 'beneficiary', modelId: beneficiaryId }, select: { id: true } }),
    ctx.prisma.alert.findMany({ where: { entityModel: 'beneficiary', entityId: beneficiaryId }, select: { id: true } }),
    ctx.prisma.beneficiary_form_assignment.findMany({ where: { beneficiaryId }, select: { id: true } }),
  ]);
  return {
    beneficiary_note: notes.map((r) => r.id),
    dms: docs.map((r) => r.id),
    alert: alerts.map((r) => r.id),
    beneficiary_form_assignment: assignments.map((r) => r.id),
  };
}

async function resolveActors(ctx: RequestContext, userIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return map;
  const users = await ctx.prisma.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, firstName: true, lastName: true },
  });
  for (const u of users) {
    const name = [u.firstName, u.lastName].filter(Boolean).join(' ').trim();
    map.set(u.id, name || 'Unknown');
  }
  return map;
}

export async function listBeneficiaryHistory(
  ctx: RequestContext,
  beneficiaryId: string,
  opts: { cursor?: string; limit?: number } = {},
): Promise<HistoryPage> {
  await assertBeneficiaryAccess(ctx, beneficiaryId);

  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 100);
  const ids = await collectEntityIds(ctx, beneficiaryId);

  // OR across the beneficiary + each sub-entity set. Empty sets are skipped so
  // the query never carries a dead `entityId IN ()` clause.
  const or: Array<Record<string, unknown>> = [{ model: 'beneficiary', entityId: beneficiaryId }];
  for (const model of ['beneficiary_note', 'dms', 'alert', 'beneficiary_form_assignment'] as const) {
    const list = ids[model];
    if (list.length > 0) or.push({ model, entityId: { in: list } });
  }

  const rows = await ctx.prisma.entity_audit_log.findMany({
    where: { OR: or },
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;

  const actors = await resolveActors(
    ctx,
    page.map((r) => r.userId).filter((v): v is string => Boolean(v)),
  );

  return {
    rows: page.map((r) => ({
      id: r.id,
      model: r.model,
      entityId: r.entityId,
      operation: r.operation,
      userId: r.userId,
      actor: r.userId ? { id: r.userId, name: actors.get(r.userId) ?? 'Unknown' } : null,
      diffJson: r.diffJson,
      createdAt: r.createdAt.toISOString(),
    })),
    nextCursor: hasMore ? (page.at(-1)?.id ?? null) : null,
  };
}
