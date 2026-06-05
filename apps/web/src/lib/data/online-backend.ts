// dataRepository — online backend (DATA-001).
//
// Reads/writes go straight to the existing Route Handlers over HTTP. This is the
// source the UI consumes through TanStack Query (the `useQuery`/`useMutation`
// wiring lands in F6); the backend itself is a plain async data source so it
// stays testable without a React tree.
//
// It does NOT enqueue ops — when online, mutations hit the server directly and
// the pull cycle reconciles the local snapshot. The offline backend
// (`offline-backend.ts`) is the one that stages writes in the sync outbox.
import { ApiError } from '@/lib/api/auth';
import type {
  DataBackend,
  DataEventListener,
  DataFilter,
  DataRecord,
  EntityEndpoint,
  SyncEntityTypeV2,
} from './types';

// ─── Entity → endpoint map ───────────────────────────────────────────────────
// Seeded with the CRITICAL entities whose Route Handlers already exist. F6
// widens this to all 13 syncable entities as it lands the per-entity tickets.
// `undefined` here means "no online backend wired yet" → the repository throws a
// clear error rather than guessing a path.
const ENTITY_ENDPOINTS: Partial<Record<SyncEntityTypeV2, EntityEndpoint>> = {
  // ─── CRITICAL (read + write, F1.5) ───────────────────────────────────────────
  beneficiary: { collection: '/api/beneficiaries', listKey: 'rows', csrf: true },
  formResponse: { collection: '/api/form-responses', listKey: 'rows', csrf: true },
  beneficiaryFormAssignment: {
    collection: '/api/beneficiary-form-assignments',
    listKey: 'rows',
    csrf: true,
  },
  dms: { collection: '/api/dms', listKey: 'rows', csrf: true },
  subjectConsentAcceptance: {
    collection: '/api/consent/acceptances',
    listKey: 'rows',
    csrf: true,
  },
  // ─── USEFUL (read-only cache, F6 DATA-005..009) ───────────────────────────────
  // These widen the online backend so `dataRepository.getMany/getOne` route to
  // the existing Route Handlers when online and to the Dexie snapshot when
  // offline. Writes still flow through their dedicated `@/lib/api/*` wrappers
  // (these entities are read-only in the sync registry).
  library: { collection: '/api/library', listKey: 'items', csrf: true },
  catalog: { collection: '/api/catalogs', csrf: true },
  formDefinition: { collection: '/api/forms/definitions', listKey: 'items', csrf: true },
  addressBook: { collection: '/api/address-book', listKey: 'items', csrf: true },
  translationKey: { collection: '/api/translations/keys', listKey: 'keys', csrf: true },
  // NOTE: `formEngineTranslation` has no standalone collection endpoint — engine
  // i18n is delivered embedded in the form resolver payload online and pulled
  // into the Dexie snapshot for offline rendering (DATA-009/010). It is read
  // through `dataRepository` only via the offline backend; no online endpoint.
};

function endpointFor(entityType: SyncEntityTypeV2): EntityEndpoint {
  const ep = ENTITY_ENDPOINTS[entityType];
  if (!ep) {
    throw new ApiError(
      0,
      'entity_online_backend_unwired',
      `No online endpoint registered for '${entityType}'. Wire it in ENTITY_ENDPOINTS (F6).`,
    );
  }
  return ep;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function call<T>(path: string, init: RequestInit, csrf: boolean): Promise<T> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (csrf) {
    const c = readCookie('ga10_csrf');
    if (c) headers['x-csrf-token'] = c;
  }
  const res = await fetch(path, { ...init, credentials: 'include', headers });
  let body: unknown = null;
  const text = await res.text();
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
  return body as T;
}

function buildQuery(filter?: DataFilter): string {
  if (!filter) return '';
  const params = new URLSearchParams();
  if (filter.search) params.set('search', filter.search);
  if (filter.sort) params.set('sort', filter.sort);
  if (filter.limit !== undefined) params.set('limit', String(filter.limit));
  if (filter.cursor) params.set('cursor', filter.cursor);
  for (const [k, v] of Object.entries(filter.where ?? {})) {
    if (v !== null && v !== undefined) params.set(k, String(v));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/** Pull the row array out of a list response, tolerating either a bare array or
 *  an enveloped `{ [listKey]: [...] }` shape. */
function extractRows<T>(body: unknown, listKey?: string): T[] {
  if (Array.isArray(body)) return body as T[];
  if (listKey && body && typeof body === 'object') {
    const arr = (body as Record<string, unknown>)[listKey];
    if (Array.isArray(arr)) return arr as T[];
  }
  return [];
}

export class OnlineDataBackend implements DataBackend {
  readonly mode = 'online' as const;

  async getOne<T extends DataRecord = DataRecord>(
    entityType: SyncEntityTypeV2,
    id: string,
  ): Promise<T | null> {
    const ep = endpointFor(entityType);
    try {
      return await call<T>(
        `${ep.collection}/${encodeURIComponent(id)}`,
        { method: 'GET' },
        false,
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }
  }

  async getMany<T extends DataRecord = DataRecord>(
    entityType: SyncEntityTypeV2,
    filter?: DataFilter,
  ): Promise<T[]> {
    const ep = endpointFor(entityType);
    const body = await call<unknown>(
      `${ep.collection}${buildQuery(filter)}`,
      { method: 'GET' },
      false,
    );
    return extractRows<T>(body, ep.listKey);
  }

  async upsert<T extends DataRecord = DataRecord>(
    entityType: SyncEntityTypeV2,
    entity: T,
  ): Promise<T> {
    const ep = endpointFor(entityType);
    const csrf = ep.csrf ?? true;
    const hasId = typeof entity.id === 'string' && entity.id.length > 0;
    if (hasId) {
      return call<T>(
        `${ep.collection}/${encodeURIComponent(entity.id)}`,
        { method: 'PUT', body: JSON.stringify(entity) },
        csrf,
      );
    }
    return call<T>(ep.collection, { method: 'POST', body: JSON.stringify(entity) }, csrf);
  }

  async remove(entityType: SyncEntityTypeV2, id: string): Promise<void> {
    const ep = endpointFor(entityType);
    await call<unknown>(
      `${ep.collection}/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      ep.csrf ?? true,
    );
  }

  /**
   * The online backend has no local change stream of its own — freshness comes
   * from TanStack Query invalidation at the UI layer. `subscribe` is a no-op
   * that returns an unsubscribe so the `DataBackend` contract is satisfied
   * uniformly with the offline backend.
   */
  subscribe(_entityType: SyncEntityTypeV2, _listener: DataEventListener): () => void {
    return () => {};
  }
}

export const onlineBackend = new OnlineDataBackend();
