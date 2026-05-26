// Runtime forms service (Phase 7a). Tier 1 — list / detail / responses + the
// offline-cache definitions feed.
//
// Restored + adapted from master. Changes vs master:
//   - the final submit path now delegates to the hardened Form Engine
//     `submit.service` (Casbin form-scope + Zod re-validation + value indexing
//     + audit event) instead of the thin master `createResponse`. The runtime
//     `POST /api/forms/[id]/responses` route forwards to it directly, so this
//     service no longer carries a `submit` of its own.
//   - `listResponses` excludes drafts (status='draft') from the admin browser.
import type { Prisma } from '@prisma/client';
import type {
  FormField,
  SerializedFormDefinition,
} from '@ga10/shared';
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import {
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
 * engine so `Ga10FormsRenderer` can resolve a form by `formCode` while offline.
 *
 * Permission gate (Casbin): `form:*` `read` — same family used by
 * `listResponses`. The check lives here (not the `withAuth` wrapper) so
 * unauthorised callers get a typed `ForbiddenError` → HTTP 403.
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

export interface ResponseRow {
  id: string;
  userEmail: string | null;
  userName: string | null;
  submittedAt: string;
  status: string;
  values: Record<string, unknown>;
}

export async function listResponses(
  ctx: RequestContext,
  roles: string[],
  formId: string,
  opts: { limit: number; offset: number },
): Promise<{ items: ResponseRow[]; total: number }> {
  // Admin-only bulk view — Casbin `report:* read`. Non-admins only see their
  // own submission history, which a later tier exposes under /my-responses.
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
      status: row.status,
      values: (row.values as Record<string, unknown>) ?? {},
    })),
    total: r.total,
  };
}
