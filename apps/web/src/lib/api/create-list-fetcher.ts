import { ApiError } from './client';
import { selectBackend } from '@/lib/data/selector';

// Generic client-side list fetcher factory. Builds the querystring (skipping
// empty params), GETs the endpoint, and normalizes the response envelope to
// `{ rows, nextCursor, total }`. Removes the per-entity `list*()` boilerplate.

export interface ListFetcherResult<Row> {
  rows: Row[];
  nextCursor?: string;
  total: number;
}

export interface CreateListFetcherOptions<Row, Opts> {
  endpoint: string;
  /** Envelope key holding the rows (e.g. `items`). Default `rows`. */
  listKey?: string;
  /** Offline fallback (e.g. read a Dexie snapshot). Advanced filter groups are online-only. */
  offline?: (opts: Opts) => Promise<ListFetcherResult<Row>>;
}

export function createListFetcher<Row, Opts = Record<string, unknown>>(
  options: CreateListFetcherOptions<Row, Opts>,
): (opts?: Opts) => Promise<ListFetcherResult<Row>> {
  const listKey = options.listKey ?? 'rows';
  return async (opts?: Opts): Promise<ListFetcherResult<Row>> => {
    const params = (opts ?? {}) as Opts;
    if (options.offline && selectBackend() === 'offline') {
      return options.offline(params);
    }

    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(params as Record<string, unknown>)) {
      if (value === undefined || value === null || value === '') continue;
      qs.set(key, String(value));
    }
    const query = qs.toString();
    const res = await fetch(`${options.endpoint}${query ? `?${query}` : ''}`, {
      method: 'GET',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
    });

    const text = await res.text();
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }
    if (!res.ok) {
      const err = (body as { error?: { code?: string; details?: unknown } } | null)?.error;
      throw new ApiError(res.status, err?.code ?? 'http_error', err?.details);
    }

    const env = (body ?? {}) as Record<string, unknown>;
    const rows = (env[listKey] ?? env.rows ?? env.items ?? []) as Row[];
    return {
      rows,
      nextCursor: env.nextCursor as string | undefined,
      total: typeof env.total === 'number' ? env.total : rows.length,
    };
  };
}
