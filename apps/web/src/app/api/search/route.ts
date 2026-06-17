import { NextResponse } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { checkAiUserRate } from '@/server/auth/rate-limit';
import { semanticSearchSchema } from '@/server/http/schemas/search';
import { globalSemanticSearch } from '@/server/services/search.service';
import { enforce } from '@/server/auth/acl';
import { resolveOfficeScope } from '@/server/auth/office-scope';
import { parseTypesParam, selectProviders } from '@/server/lib/search/registry';
import type { SearchResultItem } from '@/server/lib/search/types';
import { readSearchCache, writeSearchCache, searchCacheKey } from '@/server/lib/search-cache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await checkAiUserRate(claims.sub);

  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = semanticSearchSchema.parse(raw);

  try {
    const result = await globalSemanticSearch(ctx, claims.roles, input);
    return json(result);
  } catch (e) {
    const message = e instanceof Error ? e.message : 'internal';
    const isUpstream = /openai|anthropic|embedding|api key/i.test(message);
    ctx.logger.error({ err: e }, 'POST /api/search: unexpected error');
    return NextResponse.json(
      { error: { code: isUpstream ? 'ai_upstream' : 'internal' } },
      { status: isUpstream ? 502 : 500 },
    );
  }
});

// ─── Cross-module quick search (command palette) ─────────────────────────────
// Returns up to PER_TYPE_LIMIT matches per entity type for `?q=` (optionally
// scoped by `?types=`). Each searchable entity is a provider in the registry;
// the handler gates each by ACL, resolves its office scope, runs them in
// parallel and aggregates. Results are cached in Redis under a key that encodes
// the caller's authorization (⚠️ CRITICAL 1 — see search-cache.ts).

const PER_TYPE_LIMIT = 3;
const MIN_QUERY_LEN = 2;

export interface QuickSearchResponse {
  beneficiaries: SearchResultItem[];
  documents: SearchResultItem[];
  forms: SearchResultItem[];
}

function emptyResponse(): QuickSearchResponse {
  return { beneficiaries: [], documents: [], forms: [] };
}

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim();
  if (q.length < MIN_QUERY_LEN) {
    return json<QuickSearchResponse>(emptyResponse());
  }

  const types = parseTypesParam(req.nextUrl.searchParams.get('types'));
  const providers = selectProviders(types);

  // ⚠️ CRITICAL 1: the cache key must encode the caller's authorization so a
  // scoped user never receives an admin's cached rows.
  const cacheKey = searchCacheKey({
    roles: claims.roles,
    officeIds: ctx.user?.officeIds ?? [],
    types: types ?? ['all'],
    term: q,
  });
  const cached = await readSearchCache<QuickSearchResponse>(cacheKey);
  if (cached) return json(cached);

  // Gate each provider by ACL (parallel), keep only the permitted ones.
  const gated = await Promise.all(
    providers.map(async (provider) => ({
      provider,
      ok: await enforce(claims.roles, provider.permission, 'read').catch(() => false),
    })),
  );
  const allowed = gated.filter((g) => g.ok).map((g) => g.provider);

  // Resolve scope + query per provider in parallel.
  const results = await Promise.all(
    allowed.map(async (provider) => {
      const scope = provider.scopeResource
        ? await resolveOfficeScope(ctx, provider.scopeResource)
        : undefined;
      const items = await provider.search({
        prisma: ctx.prisma,
        term: q,
        limit: PER_TYPE_LIMIT,
        scope,
      });
      return [provider.type, items] as const;
    }),
  );

  const response = emptyResponse();
  for (const [type, items] of results) {
    if (type === 'beneficiaries' || type === 'documents' || type === 'forms') {
      response[type] = items;
    }
  }

  await writeSearchCache(cacheKey, response);
  return json(response);
});
