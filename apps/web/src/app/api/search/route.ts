import { NextResponse } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { checkAiUserRate } from '@/server/auth/rate-limit';
import { semanticSearchSchema } from '@/server/http/schemas/search';
import { globalSemanticSearch } from '@/server/services/search.service';
import { enforce } from '@/server/auth/acl';
import { createOfficeScopeResolver } from '@/server/auth/office-scope';
import { parseTypesParam, selectProviders } from '@/server/lib/search/registry';
import type { SearchResultItem } from '@/server/lib/search/types';
import { readSearchCache, writeSearchCache, searchCacheKey } from '@/server/lib/search-cache';
import { logSearchQuery, logSemanticUsed } from '@/server/lib/search/telemetry';
import { getRuntimeValue, getRuntimeSettings } from '@/server/system-settings/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await checkAiUserRate(claims.sub);

  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = semanticSearchSchema.parse(raw);
  // Apply the configurable default + cap here (one place): unifies the historical
  // 50 (schema) / 100 (repo) disagreement. Defaults reproduce current behavior.
  const rt = await getRuntimeSettings(ctx);
  input.limit = Math.min(
    input.limit ?? rt.get('search_default_limit', 20),
    rt.get('search_max_limit', 50),
  );

  try {
    const startedAt = Date.now();
    const result = await globalSemanticSearch(ctx, claims.roles, input);
    logSemanticUsed(ctx.logger, {
      term: input.q,
      hits: result.results.length,
      durationMs: Date.now() - startedAt,
    });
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

export interface QuickSearchResponse {
  beneficiaries: SearchResultItem[];
  documents: SearchResultItem[];
  forms: SearchResultItem[];
  reports: SearchResultItem[];
  offices: SearchResultItem[];
  users: SearchResultItem[];
}

function emptyResponse(): QuickSearchResponse {
  return { beneficiaries: [], documents: [], forms: [], reports: [], offices: [], users: [] };
}

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim();
  // Configurable minimum query length (default 2 = current MIN_QUERY_LEN).
  const minChars = await getRuntimeValue(ctx, 'search_min_chars');
  if (q.length < minChars) {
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
  const startedAt = Date.now();
  const cached = await readSearchCache<QuickSearchResponse>(cacheKey);
  if (cached) {
    const total =
      cached.beneficiaries.length +
      cached.documents.length +
      cached.forms.length +
      cached.reports.length +
      cached.offices.length +
      cached.users.length;
    logSearchQuery(ctx.logger, { term: q, total, types, cached: true, durationMs: Date.now() - startedAt });
    return json(cached);
  }

  // Gate each provider by ACL (parallel), keep only the permitted ones.
  // Visibility in search = the user can read OR write the entity: a role that
  // can edit/delete a beneficiary (e.g. `editor`, whose policies grant write but
  // not an explicit read) must still find it here. `admin`/`*` policies already
  // satisfy the read check via the matcher; the extra write check covers roles
  // with write-but-not-read grants. The destination page re-enforces on open.
  const gated = await Promise.all(
    providers.map(async (provider) => {
      const [canRead, canWrite] = await Promise.all([
        enforce(claims.roles, provider.permission, 'read').catch(() => false),
        enforce(claims.roles, provider.permission, 'write').catch(() => false),
      ]);
      return { provider, ok: canRead || canWrite };
    }),
  );
  const allowed = gated.filter((g) => g.ok).map((g) => g.provider);

  // Search is read-only → run the entity queries against the read replica when
  // available (offload the primary). Authorization scope stays on the primary
  // (resolveScope uses ctx.prisma) for correctness. The scope resolver memoizes
  // the descendant-office CTE so scoped users pay it once, not once per provider.
  const readPrisma = ctx.prismaReplica ?? ctx.prisma;
  const resolveScope = createOfficeScopeResolver(ctx);
  const results = await Promise.all(
    allowed.map(async (provider) => {
      const scope = provider.scopeResource
        ? await resolveScope(provider.scopeResource)
        : undefined;
      const items = await provider.search({
        prisma: readPrisma,
        term: q,
        limit: PER_TYPE_LIMIT,
        scope,
        userId: claims.sub,
      });
      return [provider.type, items] as const;
    }),
  );

  const response = emptyResponse();
  let total = 0;
  for (const [type, items] of results) {
    if (
      type === 'beneficiaries' ||
      type === 'documents' ||
      type === 'forms' ||
      type === 'reports' ||
      type === 'offices' ||
      type === 'users'
    ) {
      response[type] = items;
      total += items.length;
    }
  }

  await writeSearchCache(cacheKey, response, await getRuntimeValue(ctx, 'cache_search_ttl'));
  logSearchQuery(ctx.logger, { term: q, total, types, cached: false, durationMs: Date.now() - startedAt });
  return json(response);
});
