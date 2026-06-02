import { ForbiddenError } from '@/server/http/errors';
import type { Datasource } from '@ga10/shared';
import { whitelistedQueries } from './queries/index';
import { executePrismaQuery } from './prisma-query';

// Anti-SSRF: block private network ranges and link-local
const BLOCKED_PATTERNS = [
  /^https?:\/\/localhost/i,
  /^https?:\/\/127\./,
  /^https?:\/\/169\.254\./,
  /^https?:\/\/10\./,
  /^https?:\/\/172\.(1[6-9]|2\d|3[0-1])\./,
  /^https?:\/\/192\.168\./,
];

function validateDatasourceUrl(url: string): void {
  if (BLOCKED_PATTERNS.some((p) => p.test(url))) {
    throw new ForbiddenError('datasource_url_private_network');
  }
}

export interface SystemVars {
  currentUser?: Record<string, unknown>;
  currentDate?: Date;
  reportId?: string;
  reportHash?: string;
  verifyUrl?: string;
}

function interpolate(template: string, vars: Record<string, unknown>): string {
  return template.replace(/\{\{([^}]+)\}\}/g, (_, key: string) => {
    const parts = key.trim().split('.');
    // biome-ignore lint/suspicious/noExplicitAny: traversal of arbitrary nested object
    let val: any = vars;
    for (const part of parts) val = val?.[part];
    return val != null ? String(val) : '';
  });
}

function injectSystemVars(
  params: Record<string, unknown>,
  sys: SystemVars,
): Record<string, unknown> {
  return {
    ...params,
    currentUser: sys.currentUser ?? {},
    currentDate: sys.currentDate ?? new Date(),
    reportId: sys.reportId ?? '',
    reportHash: sys.reportHash ?? '',
    verifyUrl: sys.verifyUrl ?? process.env.REPORT_VERIFY_BASE_URL ?? '',
  };
}

export async function resolveDatasource(
  datasource: Datasource,
  params: Record<string, unknown>,
  userId: string,
  sys: SystemVars = {},
): Promise<unknown[]> {
  const enriched = injectSystemVars(params, sys);

  switch (datasource.type) {
    case 'internal': {
      const key = datasource.queryKey;
      if (!key) throw new ForbiddenError('missing_query_key');
      const fn = whitelistedQueries[key];
      if (!fn) throw new ForbiddenError(`query_not_whitelisted:${key}`);
      return fn(enriched, userId);
    }

    case 'prisma-query': {
      return executePrismaQuery(
        {
          model:   datasource.model ?? '',
          where:   datasource.where,
          select:  datasource.select,
          orderBy: datasource.orderBy,
          take:    datasource.take,
        },
        enriched,
        { userId },
      );
    }

    case 'rest-api': {
      const rawUrl = datasource.url;
      if (!rawUrl) throw new ForbiddenError('missing_datasource_url');
      const url = interpolate(rawUrl, enriched);
      validateDatasourceUrl(url);

      const res = await fetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) {
        throw new Error(`Datasource REST request failed: ${res.status}`);
      }
      const data: unknown = await res.json();
      return Array.isArray(data) ? data : [data];
    }

    case 'graphql': {
      const rawUrl = datasource.url;
      if (!rawUrl) throw new ForbiddenError('missing_datasource_url');
      const url = interpolate(rawUrl, enriched);
      validateDatasourceUrl(url);

      const query = datasource.graphqlQuery;
      if (!query) throw new ForbiddenError('missing_graphql_query');

      // Variables: enriched params minus system-injected keys
      const SYSTEM_KEYS = new Set(['currentUser', 'currentDate', 'reportId', 'reportHash', 'verifyUrl']);
      const variables = Object.fromEntries(
        Object.entries(enriched).filter(([k]) => !SYSTEM_KEYS.has(k)),
      );

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }),
      });
      if (!res.ok) throw new Error(`GraphQL request failed: ${res.status}`);

      const json = await res.json() as { data?: Record<string, unknown>; errors?: unknown[] };
      if (json.errors?.length) throw new Error(`GraphQL errors: ${JSON.stringify(json.errors)}`);

      const data = json.data;
      if (!data) return [];
      // Return the first key in data — typically the query root field
      const firstKey = Object.keys(data)[0];
      if (!firstKey) return [];
      const value = data[firstKey];
      return Array.isArray(value) ? value as unknown[] : [value];
    }

    case 'static': {
      const data = datasource.data;
      return Array.isArray(data) ? data : data != null ? [data] : [];
    }

    default:
      return [];
  }
}
