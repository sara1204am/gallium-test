import type { RequestContext } from '../../http/context';
import { ForbiddenError, NotFoundError } from '../../http/errors';
import { enforce } from '../../auth/acl';
import { formEngineExportQueue } from '../../queues/form-engine-export.queue';

export interface ExportFilters {
  from?: string;
  to?: string;
  status?: 'submitted' | 'draft';
  fieldFilters?: Record<string, string>;
}

export interface ExportInput {
  format: 'csv' | 'xlsx';
  filters?: ExportFilters;
}

export interface ExportResult {
  sync: boolean;
  jobId?: string;
  rowCount?: number;
}

const SYNC_THRESHOLD = 500;

export async function exportFormResponses(
  ctx: RequestContext,
  formDefinitionId: string,
  input: ExportInput,
): Promise<ExportResult> {
  const allowed = await enforce(ctx.user?.roles ?? [], 'form-engine:export', 'write');
  if (!allowed) throw new ForbiddenError('export_denied');

  const form = await ctx.prisma.form_definition.findUnique({
    where: { id: formDefinitionId },
    select: { id: true, slug: true, name: true },
  });
  if (!form) throw new NotFoundError('form_not_found');

  // AI: any allowed because dynamic where object built from optional filter fields
  const where: Record<string, unknown> = { formDefinitionId };
  if (input.filters?.status) where.status = input.filters.status;
  if (input.filters?.from || input.filters?.to) {
    const submittedAt: Record<string, Date> = {};
    if (input.filters.from) submittedAt.gte = new Date(input.filters.from);
    if (input.filters.to) submittedAt.lte = new Date(input.filters.to);
    where.submittedAt = submittedAt;
  }

  // AI: any allowed because Prisma JSON type constraints with dynamic where
  const count = await ctx.prisma.form_response.count({ where: where as any });

  if (count < SYNC_THRESHOLD) {
    return { sync: true, rowCount: count };
  }

  const job = await ctx.prisma.form_export_job.create({
    data: {
      formDefinitionId,
      requestedBy: ctx.user?.id ?? 'anonymous',
      format: input.format,
      // AI: any allowed because Prisma JSON type constraints
      filters: (input.filters ?? {}) as any,
      status: 'queued',
      rowCount: count,
    },
  });

  await formEngineExportQueue.add('export', {
    jobId: job.id,
    formDefinitionId,
    formSlug: form.slug,
    format: input.format,
    filters: input.filters as Record<string, unknown>,
    userId: ctx.user?.id ?? 'anonymous',
  }, {
    jobId: `export-${job.id}`,
    removeOnComplete: { age: 7 * 86400 },
    removeOnFail: { age: 7 * 86400 },
  });

  return { sync: false, jobId: job.id };
}
