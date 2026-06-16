// Form Engine — hardened submit service.
//
// Replaces trust-the-client submit with:
//   1. Casbin form-access enforcement (resolver-level scope).
//   2. Server-side Zod re-validation from the published schema
//      (`buildResponseSchema` from `@ga10/shared`).
//   3. Cross-field rule re-evaluation.
//   4. Hybrid value indexing into `form_field_value`.
//   5. Domain event into `unified_application_log` (audit footprint).
//   6. CAPTCHA + rate-limit gates are applied UPSTREAM in the route handler;
//      this service trusts that those have passed.
//
// Restored + adapted from master. Change vs master: the `form_relation` table
// no longer exists, so the Casbin object is always the default `form:<slug>`
// scope (no per-form relation override).

import { randomUUID } from 'node:crypto';
import { buildResponseSchema, type FormField } from '@ga10/shared';
import { formEnginePivotRefreshQueue } from '../../queues/form-engine-pivot-refresh.queue';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { enforce } from '../../auth/acl';
import type { RequestContext } from '../../http/context';
import { ForbiddenError, NotFoundError, ValidationError } from '../../http/errors';
import { findById } from '../../repositories/form.repository';
import { evaluateCrossField, type CrossFieldRule } from './cross-field';

export interface SubmitInput {
  formId: string;
  values: unknown;
  recordId?: string | null;
  recordModel?: string | null;
}

export interface SubmitResult {
  id: string;
  submittedAt: string;
  schemaVersion: number;
}

function parseFields(raw: Prisma.JsonValue): FormField[] {
  return Array.isArray(raw) ? (raw as unknown as FormField[]) : [];
}

function readCrossFieldRules(raw: Prisma.JsonValue): CrossFieldRule[] {
  // Cross-field rules are stored under a custom `__crossField` marker inside
  // the fields JSON envelope. The `fields` column is opaque so it survives.
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const cf = (raw as { __crossField?: unknown }).__crossField;
  return Array.isArray(cf) ? (cf as CrossFieldRule[]) : [];
}

function flattenForIndexing(
  values: Record<string, unknown>,
  fields: FormField[],
): Array<{ fieldKey: string; uid?: string; code?: string; valueText?: string }> {
  const out: Array<{ fieldKey: string; uid?: string; code?: string; valueText?: string }> = [];
  for (const field of fields) {
    const v = values[field.name];
    if (v == null) continue;
    // Hybrid encoding for select-like fields: `{ uid, code }` stored verbatim.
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

export async function submitForm(
  ctx: RequestContext,
  userId: string | null,
  input: SubmitInput,
): Promise<SubmitResult> {
  const form = await findById(ctx.prisma, input.formId);
  if (!form) throw new NotFoundError('form_not_found');

  const scope = `form:${form.slug}`;
  const allowed = await enforce(ctx.user?.roles ?? [], scope, 'write');
  if (!allowed) throw new ForbiddenError('form_submit_denied');

  const fields = parseFields(form.fields);
  const schema = buildResponseSchema(fields);

  let parsed: Record<string, unknown>;
  try {
    parsed = schema.parse(input.values);
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError(e.flatten());
    throw e;
  }

  // Cross-field rules. Failures map to the Zod-style { fieldErrors } shape so
  // the client can highlight the same fields it would for a single-field error.
  const crossRules = readCrossFieldRules(form.fields);
  if (crossRules.length > 0) {
    const failures = evaluateCrossField(crossRules, parsed);
    if (failures.length > 0) {
      const fieldErrors: Record<string, string[]> = {};
      for (const f of failures) {
        let messages = fieldErrors[f.fieldKey];
        if (messages == null) {
          messages = [];
          fieldErrors[f.fieldKey] = messages;
        }
        messages.push(f.message);
      }
      throw new ValidationError({ fieldErrors, formErrors: [] });
    }
  }

  const result = await ctx.prisma.$transaction(async (tx) => {
    const created = await tx.form_response.create({
      data: {
        formDefinitionId: form.id,
        userId,
        values: parsed as Prisma.InputJsonValue,
        ipAddress: ctx.ip ?? null,
        status: 'submitted',
        schemaVersion: form.version,
        recordId: input.recordId ?? null,
        recordModel: input.recordModel ?? null,
      },
      select: { id: true, submittedAt: true },
    });

    // Populate the auxiliary index for fast filtering.
    const indexRows = flattenForIndexing(parsed, fields).map((row) => ({
      id: randomUUID(),
      responseId: created.id,
      recordId: input.recordId ?? null,
      formId: form.id,
      fieldKey: row.fieldKey,
      uid: row.uid ?? null,
      code: row.code ?? null,
      valueText: row.valueText ?? null,
    }));
    if (indexRows.length > 0) {
      await tx.form_field_value.createMany({ data: indexRows });
    }

    // Domain event for the audit log.
    await tx.unified_application_log.create({
      data: {
        userId: userId ?? null,
        ipAddress: ctx.ip ?? null,
        module: 'form-engine',
        actionType: 'submit',
        metadata: {
          formId: form.id,
          formSlug: form.slug,
          responseId: created.id,
          recordId: input.recordId ?? null,
          recordModel: input.recordModel ?? null,
          schemaVersion: form.version,
        } as Prisma.InputJsonValue,
        level: 'info',
      },
    });

    return created;
  });

  // Enqueue pivot refresh (debounced)
  formEnginePivotRefreshQueue.add('refresh', {
    formDefinitionId: form.id,
    formSlug: form.slug,
  }, {
    jobId: `pivot-${form.slug}`,
    delay: 30_000,
    removeOnComplete: true,
  }).catch(() => { /* non-critical */ });

  return {
    id: result.id,
    submittedAt: result.submittedAt.toISOString(),
    schemaVersion: form.version,
  };
}
