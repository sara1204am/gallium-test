// Runtime forms service — slimmed in the form-engine redesign.
//
// The `/forms` runtime UI was removed; staff fill published forms via the
// public `/f/[token]` flow (beneficiary assignments) and admins browse
// submissions from the Form Engine Workbench's Responses panel. What stays:
//
//   - `listPublishedDefinitions(ctx, roles)` — offline-cache feed consumed by
//     `GET /api/forms/definitions` and persisted client-side by the sync
//     engine so `Ga10FormsRenderer` can resolve a form by `formCode` while
//     offline. Casbin gate: `form:* read`.
//   - `listResponses(ctx, roles, formId, opts)` — admin response browser used
//     by the Form Engine Workbench responses panel
//     (`GET /api/form-engine/workbench-forms/[formId]/responses`). Casbin
//     gate: `report:* read`. Drafts are excluded server-side via the
//     repository filter.
//
// Hard submit + per-form schema fetch were both deleted; submission goes
// through `form-engine/submit.service` (or the public token surface) and
// schema renders through the Form Engine resolver.
import type { Prisma } from '@prisma/client';
import type {
  FormField,
  SerializedFormDefinition,
} from '@ga10/shared';
import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import {
  listActiveWithFields,
  listResponsesByForm,
} from '../repositories/form.repository';

function parseFields(raw: Prisma.JsonValue): FormField[] {
  if (Array.isArray(raw)) return raw as unknown as FormField[];
  return [];
}

/**
 * Offline-cache feed: every active form definition rendered as a
 * `SerializedFormDefinition` ({ formId, version, schema }). Consumed by
 * `GET /api/forms/definitions` and persisted client-side by the periodic-sync
 * engine so `Ga10FormsRenderer` can resolve a form by `formCode` while offline.
 *
 * Permission gate (Casbin): `form:*` `read`. The check lives here (not the
 * `withAuth` wrapper) so unauthorised callers get a typed `ForbiddenError` →
 * HTTP 403.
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

export interface ResponseRow {
  id: string;
  userEmail: string | null;
  userName: string | null;
  submittedAt: string;
  status: string;
  values: Record<string, unknown>;
}

/**
 * Admin response browser — Casbin `report:* read`. Drafts are excluded server-
 * side. Powers the Form Engine Workbench responses panel.
 */
export async function listResponses(
  ctx: RequestContext,
  roles: string[],
  formId: string,
  opts: { limit: number; offset: number },
): Promise<{ items: ResponseRow[]; total: number }> {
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
