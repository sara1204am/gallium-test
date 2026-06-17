// REQ-23: draft autosave service. Stores partial responses as `form_response`
// rows with `status='draft'`. A single (userId, formId, recordId?) tuple maps
// to one draft; saving twice upserts the row instead of creating duplicates.

import type { Prisma } from '@prisma/client';
import type { RequestContext } from '../../http/context';
import { NotFoundError } from '../../http/errors';

export interface SaveDraftInput {
  formId: string;
  recordId?: string | null;
  recordModel?: string | null;
  values: Record<string, unknown>;
}

export interface SaveDraftResult {
  id: string;
  savedAt: string;
}

export async function saveDraft(
  ctx: RequestContext,
  userId: string,
  input: SaveDraftInput,
): Promise<SaveDraftResult> {
  const form = await ctx.prisma.form_definition.findUnique({
    where: { id: input.formId },
    select: { id: true, version: true },
  });
  if (!form) throw new NotFoundError('form_not_found');

  const existing = await ctx.prisma.form_response.findFirst({
    where: {
      formDefinitionId: form.id,
      userId,
      status: 'draft',
      recordId: input.recordId ?? null,
      recordModel: input.recordModel ?? null,
    },
    select: { id: true },
  });

  if (existing) {
    const updated = await ctx.prisma.form_response.update({
      where: { id: existing.id },
      data: {
        values: input.values as Prisma.InputJsonValue,
        schemaVersion: form.version,
      },
      select: { id: true, submittedAt: true },
    });
    return { id: updated.id, savedAt: updated.submittedAt.toISOString() };
  }

  const created = await ctx.prisma.form_response.create({
    data: {
      formDefinitionId: form.id,
      userId,
      values: input.values as Prisma.InputJsonValue,
      status: 'draft',
      schemaVersion: form.version,
      recordId: input.recordId ?? null,
      recordModel: input.recordModel ?? null,
      ipAddress: ctx.ip ?? null,
    },
    select: { id: true, submittedAt: true },
  });
  return { id: created.id, savedAt: created.submittedAt.toISOString() };
}

export async function getDraft(
  ctx: RequestContext,
  userId: string,
  formId: string,
  filter: { recordId?: string | null; recordModel?: string | null } = {},
): Promise<{ id: string; values: unknown; savedAt: string } | null> {
  const row = await ctx.prisma.form_response.findFirst({
    where: {
      formDefinitionId: formId,
      userId,
      status: 'draft',
      recordId: filter.recordId ?? null,
      recordModel: filter.recordModel ?? null,
    },
    select: { id: true, values: true, submittedAt: true },
    orderBy: { submittedAt: 'desc' },
  });
  if (!row) return null;
  return { id: row.id, values: row.values, savedAt: row.submittedAt.toISOString() };
}
