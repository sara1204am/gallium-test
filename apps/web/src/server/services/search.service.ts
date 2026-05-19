import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { embed, fmtVector } from '../ai/embedding';
import { semanticSearch } from '../repositories/search-index.repository';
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

  const hits = await semanticSearch(ctx.prisma, {
    vectorStr,
    limit: input.limit,
    entityTypes: input.entityTypes,
    officeId: input.officeId,
  }, ctx.prismaReplica);

  ctx.logger.info(
    { q: input.q.slice(0, 80), hits: hits.length },
    'search.semantic',
  );

  return { results: hits };
}
