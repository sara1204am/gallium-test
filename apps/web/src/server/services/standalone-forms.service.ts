// Standalone Forms service — PUBLIC token surface (Phase 7a).
//
// Restored from master, scoped to ONLY the two functions the public token route
// (`/api/forms/public/[token]`) needs:
//   - getStandaloneByToken — render a token-gated form (anonymous read)
//   - submitStandalone     — single-use submit (anonymous write) + alert enqueue
//
// The authoring/management surface (AI form-from-description, placement CRUD,
// token issuing, admin list/detail) is NOT restored here — it belongs to the
// standalone-forms admin module. TODO(Phase 7b): rebuild those alongside the
// admin UI; they pull in `ai/client`, `ai/prompts/*`, and placement schemas
// that are out of scope for the runtime fill flow.

import crypto from 'node:crypto';
import type { RequestContext } from '../http/context';
import {
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '../http/errors';
import { standaloneAlertQueue } from '../queues/standalone-alert.queue';
import type { SubmitStandaloneInput } from '../http/schemas/standalone-forms';

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Resolve a token-gated standalone form for anonymous filling. Validates the
 * single-use access token (exists / not consumed / not expired) and the parent
 * standalone's `active` status before exposing any schema.
 */
export async function getStandaloneByToken(ctx: RequestContext, token: string) {
  if (!token || token.length < 16) throw new UnauthorizedError('invalid_token');
  const tokenHash = hashToken(token);
  const row = await ctx.prisma.form_access_token.findUnique({
    where: { tokenHash },
    include: {
      standalone: {
        include: {
          formDefinition: {
            select: {
              id: true,
              slug: true,
              name: true,
              version: true,
              fields: true,
              description: true,
            },
          },
        },
      },
    },
  });
  if (!row) throw new UnauthorizedError('invalid_token');
  if (row.consumedAt) throw new ConflictError('token_consumed');
  if (row.expiresAt.getTime() < Date.now()) throw new UnauthorizedError('token_expired');
  if (row.standalone.status !== 'active') throw new ConflictError('standalone_inactive');
  return {
    formDefinition: row.standalone.formDefinition,
    standalone: {
      id: row.standalone.id,
      name: row.standalone.name,
      description: row.standalone.description,
    },
    expiresAt: row.expiresAt,
  };
}

/**
 * Anonymous single-use submit. Consumes the token BEFORE creating the response
 * (inside one transaction) so a race can't reuse it, then fires the auto-routing
 * alert job (fire-and-forget).
 */
export async function submitStandalone(
  ctx: RequestContext,
  token: string,
  input: SubmitStandaloneInput,
  ip: string | null,
): Promise<{ responseId: string }> {
  if (!token || token.length < 16) throw new UnauthorizedError('invalid_token');
  const tokenHash = hashToken(token);

  return ctx.prisma.$transaction(async (tx) => {
    const tok = await tx.form_access_token.findUnique({
      where: { tokenHash },
      include: {
        standalone: {
          select: {
            id: true,
            formDefinitionId: true,
            anonymousAllowed: true,
            status: true,
          },
        },
      },
    });
    if (!tok) throw new UnauthorizedError('invalid_token');
    if (tok.consumedAt) throw new ConflictError('token_consumed');
    if (tok.expiresAt.getTime() < Date.now()) throw new UnauthorizedError('token_expired');
    if (tok.standalone.status !== 'active') throw new ConflictError('standalone_inactive');
    if (!tok.standalone.anonymousAllowed) throw new ForbiddenError('anonymous_not_allowed');

    // Consume token (single-use) BEFORE creating the response.
    await tx.form_access_token.update({
      where: { tokenHash },
      data: { consumedAt: new Date(), ipAddress: ip },
    });

    const response = await tx.form_response.create({
      data: {
        formDefinitionId: tok.standalone.formDefinitionId,
        userId: null,
        values: input.values as object,
        ipAddress: ip,
      },
      select: { id: true, submittedAt: true },
    });

    // Fire-and-forget auto-routing alert. The worker owns retries.
    void standaloneAlertQueue
      .add('route-and-alert', {
        responseId: response.id,
        formStandaloneId: tok.standalone.id,
        values: input.values,
      })
      .catch((err: unknown) => ctx.logger.warn({ err }, 'standalone: alert enqueue failed'));

    return { responseId: response.id };
  });
}
