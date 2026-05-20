// Forms service. Tier 1 — read + submit. Validates submitted values against
// the form's field array via a Zod schema built at request time.
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import {
  buildResponseSchema,
  type FormField,
  type SerializedFormDefinition,
} from '@ga10/shared';
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError, ValidationError } from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import {
  createResponse,
  findById,
  listActive,
  listActiveWithFields,
  listResponsesByForm,
} from '../repositories/form.repository';

export interface FormSummary {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  version: number;
  status: string;
}

export interface FormDetail extends FormSummary {
  fields: FormField[];
}

function parseFields(raw: Prisma.JsonValue): FormField[] {
  if (Array.isArray(raw)) return raw as unknown as FormField[];
  return [];
}

export async function list(ctx: RequestContext): Promise<FormSummary[]> {
  const rows = await listActive(ctx.prisma);
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description ?? null,
    version: r.version,
    status: r.status,
  }));
}

/**
 * Offline-cache feed: every active form definition rendered as a
 * `SerializedFormDefinition` ({ formId, version, schema }). Consumed by
 * `GET /api/forms/definitions` and persisted client-side by the periodic-sync
 * engine (Agent D) so `Ga10FormsRenderer` (Agent F) can resolve a form by
 * `formCode` while offline.
 *
 * Permission gate (Casbin): `form:*` `read` — same family used by
 * `listResponses`. The wrapper-level `withAuth` is not extended with a
 * permission option (it has none); the check lives here so unauthorised callers
 * get a typed `ForbiddenError` → HTTP 403.
 */
export async function listPublishedDefinitions(
  ctx: RequestContext,
  roles: string[],
): Promise<SerializedFormDefinition[]> {
  if (!(await aclEnforce(roles, 'form:*', 'read'))) {
    throw new ForbiddenError('forbidden');
  }
  const rows = await listActiveWithFields(ctx.prisma);
  return rows.map((r) => ({
    formId: r.id,
    version: r.version,
    schema: {
      code: r.slug,
      title: r.name,
      fields: parseFields(r.fields),
    },
  }));
}

export async function get(ctx: RequestContext, id: string): Promise<FormDetail> {
  const row = await findById(ctx.prisma, id);
  if (!row) throw new NotFoundError('form_not_found');
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description ?? null,
    version: row.version,
    status: row.status,
    fields: parseFields(row.fields),
  };
}

export interface SubmitResult {
  id: string;
  submittedAt: string;
}

export async function submit(
  ctx: RequestContext,
  userId: string,
  formId: string,
  values: unknown,
): Promise<SubmitResult> {
  const form = await findById(ctx.prisma, formId);
  if (!form) throw new NotFoundError('form_not_found');

  const schema = buildResponseSchema(parseFields(form.fields));
  let parsed: Record<string, unknown>;
  try {
    parsed = schema.parse(values);
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError(e.flatten());
    throw e;
  }

  const r = await createResponse(ctx.prisma, {
    formDefinitionId: form.id,
    userId,
    values: parsed as Prisma.InputJsonValue,
    ip: ctx.ip ?? null,
  });
  return { id: r.id, submittedAt: r.submittedAt.toISOString() };
}

export interface ResponseRow {
  id: string;
  userEmail: string | null;
  userName: string | null;
  submittedAt: string;
  values: Record<string, unknown>;
}

export async function listResponses(
  ctx: RequestContext,
  roles: string[],
  formId: string,
  opts: { limit: number; offset: number },
): Promise<{ items: ResponseRow[]; total: number }> {
  // Admin-only — non-admin users only see their own submission history,
  // which Tier 2 will expose under /forms/[id]/my-responses. For now,
  // gate the bulk view.
  if (!(await aclEnforce(roles, 'report:*', 'read'))) {
    throw new ForbiddenError('forbidden');
  }
  const r = await listResponsesByForm(ctx.prisma, formId, opts);
  return {
    items: r.items.map((row) => ({
      id: row.id,
      userEmail: row.user?.email ?? null,
      userName: row.user
        ? [row.user.firstName, row.user.lastName].filter(Boolean).join(' ') || null
        : null,
      submittedAt: row.submittedAt.toISOString(),
      values: (row.values as Record<string, unknown>) ?? {},
    })),
    total: r.total,
  };
}
