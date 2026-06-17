import { randomUUID } from 'node:crypto';
import { buildResponseSchema, type FormField } from '@ga10/shared';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { enforce } from '../../auth/acl';
import type { RequestContext } from '../../http/context';
import { ForbiddenError, NotFoundError, ValidationError } from '../../http/errors';
import { formEnginePivotRefreshQueue } from '../../queues/form-engine-pivot-refresh.queue';
import { evaluateCrossField, type CrossFieldRule } from './cross-field';

export interface AmendInput {
  newValues: Record<string, unknown>;
  reason?: string;
}

export interface AmendResult {
  amendmentId: string;
  version: number;
  changedFields: string[];
}

function computeDiff(
  previous: Record<string, unknown>,
  current: Record<string, unknown>,
): string[] {
  const allKeys = new Set([...Object.keys(previous), ...Object.keys(current)]);
  const changed: string[] = [];
  for (const key of allKeys) {
    const prevVal = previous[key];
    const currVal = current[key];
    if (prevVal === undefined && currVal === undefined) continue;
    if (prevVal === undefined || currVal === undefined) { changed.push(key); continue; }
    if (JSON.stringify(prevVal) !== JSON.stringify(currVal)) changed.push(key);
  }
  return changed;
}

function parseFields(raw: Prisma.JsonValue): FormField[] {
  return Array.isArray(raw) ? (raw as unknown as FormField[]) : [];
}

/**
 * Cross-field rules live under a `__crossField` marker inside the fields JSON
 * envelope (same encoding `submit.service.ts` reads). Amendments must re-run
 * these rules against the merged values so an amendment cannot smuggle in a
 * combination that the original submit would have rejected.
 */
function readCrossFieldRules(raw: Prisma.JsonValue): CrossFieldRule[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const cf = (raw as { __crossField?: unknown }).__crossField;
  return Array.isArray(cf) ? (cf as CrossFieldRule[]) : [];
}

function flattenForIndexing(
  values: Record<string, unknown>,
  fields: FormField[],
  changedFields: string[],
): Array<{ fieldKey: string; uid?: string; code?: string; valueText?: string }> {
  const out: Array<{ fieldKey: string; uid?: string; code?: string; valueText?: string }> = [];
  for (const field of fields) {
    if (!changedFields.includes(field.name)) continue;
    const v = values[field.name];
    if (v == null) continue;
    if (v && typeof v === 'object' && !Array.isArray(v) && ('uid' in v || 'code' in v)) {
      const obj = v as { uid?: string; code?: string };
      out.push({ fieldKey: field.name, uid: obj.uid, code: obj.code });
      continue;
    }
    if (Array.isArray(v)) {
      for (const item of v) {
        if (item && typeof item === 'object' && ('uid' in (item as object) || 'code' in (item as object))) {
          const obj = item as { uid?: string; code?: string };
          out.push({ fieldKey: field.name, uid: obj.uid, code: obj.code });
        } else {
          out.push({ fieldKey: field.name, valueText: String(item) });
        }
      }
      continue;
    }
    out.push({ fieldKey: field.name, valueText: String(v) });
  }
  return out;
}

/**
 * List the amendment audit trail for a response. SECURITY (REQUIREMENTS R12b):
 * the GET route previously queried Prisma directly with NO authorization; this
 * moves the read into the service and enforces the same form-response scope as
 * the write path (read action) after confirming the response exists.
 */
export async function listAmendments(
  ctx: RequestContext,
  responseId: string,
): Promise<{ amendments: unknown[] }> {
  const response = await ctx.prisma.form_response.findUnique({
    where: { id: responseId },
    select: { id: true },
  });
  if (!response) throw new NotFoundError('response_not_found');

  const allowed = await enforce(ctx.user?.roles ?? [], 'form:response:amend', 'read');
  if (!allowed) throw new ForbiddenError('amend_read_denied');

  const amendments = await ctx.prisma.form_response_amendment.findMany({
    where: { responseId },
    orderBy: { version: 'asc' },
  });
  return { amendments };
}

export async function amendResponse(
  ctx: RequestContext,
  responseId: string,
  input: AmendInput,
): Promise<AmendResult> {
  const response = await ctx.prisma.form_response.findUnique({
    where: { id: responseId },
    include: { formDefinition: true },
  });
  if (!response) throw new NotFoundError('response_not_found');

  const allowed = await enforce(ctx.user?.roles ?? [], 'form:response:amend', 'write');
  if (!allowed) throw new ForbiddenError('amend_denied');

  const fields = parseFields(response.formDefinition.fields);
  const schema = buildResponseSchema(fields);

  let parsed: Record<string, unknown>;
  try {
    parsed = schema.parse(input.newValues);
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError(e.flatten());
    throw e;
  }

  // Re-run cross-field validation against the amended (full) value set, mirroring
  // `submit.service.ts`. The amendment persists `parsed` as the complete response
  // payload, so evaluating the rules against `parsed` reflects the post-amend state.
  // Failures map to the same Zod-style `{ fieldErrors }` shape submit emits.
  const crossRules = readCrossFieldRules(response.formDefinition.fields);
  if (crossRules.length > 0) {
    const failures = evaluateCrossField(crossRules, parsed);
    if (failures.length > 0) {
      const fieldErrors: Record<string, string[]> = {};
      for (const f of failures) {
        const bucket = fieldErrors[f.fieldKey] ?? [];
        bucket.push(f.message);
        fieldErrors[f.fieldKey] = bucket;
      }
      throw new ValidationError({ fieldErrors, formErrors: [] });
    }
  }

  const previousValues = response.values as Record<string, unknown>;
  const changedFields = computeDiff(previousValues, parsed);

  if (changedFields.length === 0) {
    throw new ValidationError({ fieldErrors: {}, formErrors: ['No changes detected'] });
  }

  const lastAmendment = await ctx.prisma.form_response_amendment.findFirst({
    where: { responseId },
    orderBy: { version: 'desc' },
    select: { version: true },
  });
  const nextVersion = (lastAmendment?.version ?? 0) + 1;

  const result = await ctx.prisma.$transaction(async (tx) => {
    const amendment = await tx.form_response_amendment.create({
      data: {
        responseId,
        version: nextVersion,
        previousValues: previousValues as Prisma.InputJsonValue,
        newValues: parsed as Prisma.InputJsonValue,
        changedFields,
        amendedBy: ctx.user?.id ?? 'system',
        reason: input.reason ?? null,
        ipAddress: ctx.ip ?? null,
      },
    });

    await tx.form_response.update({
      where: { id: responseId },
      data: { values: parsed as Prisma.InputJsonValue },
    });

    await tx.form_field_value.deleteMany({
      where: { responseId, fieldKey: { in: changedFields } },
    });

    const indexRows = flattenForIndexing(parsed, fields, changedFields).map(row => ({
      id: randomUUID(),
      responseId,
      recordId: response.recordId ?? null,
      formId: response.formDefinitionId,
      fieldKey: row.fieldKey,
      uid: row.uid ?? null,
      code: row.code ?? null,
      valueText: row.valueText ?? null,
    }));

    if (indexRows.length > 0) {
      await tx.form_field_value.createMany({ data: indexRows });
    }

    await tx.unified_application_log.create({
      data: {
        userId: ctx.user?.id ?? null,
        ipAddress: ctx.ip ?? null,
        module: 'form-engine',
        actionType: 'amend',
        metadata: {
          responseId,
          formId: response.formDefinitionId,
          changedFields,
          amendmentId: amendment.id,
          version: nextVersion,
        } as Prisma.InputJsonValue,
        level: 'info',
      },
    });

    return { amendmentId: amendment.id, version: nextVersion, changedFields };
  });

  formEnginePivotRefreshQueue.add('refresh', {
    formDefinitionId: response.formDefinitionId,
    formSlug: response.formDefinition.slug,
  }, {
    jobId: `pivot-${response.formDefinition.slug}`,
    delay: 30_000,
    removeOnComplete: true,
  }).catch(() => { /* non-critical */ });

  return result;
}
