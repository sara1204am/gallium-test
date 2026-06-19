import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope } from '../auth/office-scope';
import { embed, fmtVector } from '../ai/embedding';
import { semanticSearch } from '../repositories/search-index.repository';
import { indexAuthFor } from '../lib/search/indexer';
import type { SemanticSearchInput } from '../http/schemas/search';

export interface SearchResult {
  entityType: string;
  entityId: string;
  score: number;
  excerpt: string;
}

export async function globalSemanticSearch(
  ctx: RequestContext,
  roles: string[],
  input: SemanticSearchInput,
): Promise<{ results: SearchResult[] }> {
  if (!(await enforce(roles, 'ai:*', 'read'))) {
    throw new ForbiddenError('ai_read_denied');
  }

  const vector = await embed(input.q);
  const vectorStr = fmtVector(vector);

  // Over-fetch: the index is global, so we authorize each hit below and need
  // headroom for the ones we drop.
  // The route handler clamps `limit` to the configurable default/cap before
  // calling this; the `?? 20` is just a type-safety fallback for direct callers.
  const wanted = input.limit ?? 20;
  const hits = await semanticSearch(
    ctx.prisma,
    {
      vectorStr,
      limit: Math.min(wanted * 4, 100),
      entityTypes: input.entityTypes,
      officeId: input.officeId,
    },
    ctx.prismaReplica,
  );

  // ⚠️ Authorize every hit by the caller's per-entity ACL + office scope. The
  // POST is only gated by `ai:*`; without this an ai:* user could read another
  // office's beneficiaries/documents or admin-only users via the shared index.
  const typeAllowed = new Map<string, boolean>();
  const scopeByResource = new Map<string, string[] | undefined>();

  const results: SearchResult[] = [];
  for (const hit of hits) {
    const meta = indexAuthFor(hit.entityType);
    if (!meta) continue; // unknown/unindexed type → never expose

    let allowed = typeAllowed.get(hit.entityType);
    if (allowed === undefined) {
      const [canRead, canWrite] = await Promise.all([
        enforce(roles, meta.permission, 'read').catch(() => false),
        enforce(roles, meta.permission, 'write').catch(() => false),
      ]);
      allowed = canRead || canWrite;
      typeAllowed.set(hit.entityType, allowed);
    }
    if (!allowed) continue;

    if (meta.scopeResource) {
      if (!scopeByResource.has(meta.scopeResource)) {
        scopeByResource.set(meta.scopeResource, await resolveOfficeScope(ctx, meta.scopeResource));
      }
      const scope = scopeByResource.get(meta.scopeResource);
      // undefined = admin/cross-office (no filter). Otherwise the entity's office
      // must be within scope; a null office fails closed for scoped users.
      if (scope !== undefined && (hit.officeId === null || !scope.includes(hit.officeId))) {
        continue;
      }
    }

    results.push({
      entityType: hit.entityType,
      entityId: hit.entityId,
      score: hit.score,
      excerpt: hit.excerpt,
    });
    if (results.length >= wanted) break;
  }

  ctx.logger.info({ q: input.q.slice(0, 80), hits: results.length }, 'search.semantic');
  return { results };
}
