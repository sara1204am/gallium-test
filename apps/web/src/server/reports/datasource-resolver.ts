import { ForbiddenError } from '@/server/http/errors';
import type { Datasource, TransformStep } from '@ga10/shared';
import { whitelistedQueries } from './queries/index';
import { executePrismaQuery } from './prisma-query';
import { datasourceCacheKey, readDatasourceCache, writeDatasourceCache } from './datasource-cache';

// Anti-SSRF: validate by PARSED HOST (not the raw URL string), covering
// loopback/link-local/private ranges, IPv6 loopback/ULA/link-local, and IPv4
// numeric encodings (decimal/octal/hex single-number hosts). The host is
// normalized (lowercased, brackets stripped) before checking.
//
// Residual risk: DNS-rebinding via a PUBLIC hostname that resolves to a private
// IP is NOT closed here — this is a synchronous validator and does not resolve
// DNS. The gold-standard fix is DNS-resolution pinning (resolve hostname →
// reject if the resolved IP is private → connect to that pinned IP). Harden
// later if untrusted datasource URLs become a higher-value target.

/** Normalize a parsed URL hostname: lowercase and strip IPv6 brackets. */
function normalizeHost(hostname: string): string {
  let h = hostname.toLowerCase();
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);
  return h;
}

/** True if an IPv4 dotted-quad (e.g. "127.5.5.5") is in a blocked range. */
function isBlockedIPv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  const c = Number(m[3]);
  const d = Number(m[4]);
  if (a > 255 || b > 255 || c > 255 || d > 255) return false;
  if (a === 0) return true; // 0.0.0.0/8 (incl. 0.0.0.0)
  if (a === 127) return true; // loopback 127.0.0.0/8
  if (a === 10) return true; // private 10.0.0.0/8
  if (a === 169 && b === 254) return true; // link-local/metadata 169.254.0.0/16
  if (a === 192 && b === 168) return true; // private 192.168.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // private 172.16.0.0/12
  return false;
}

/**
 * Resolve an IPv4 "numeric" host (a single decimal/octal/hex integer with no
 * dots, e.g. 2130706433, 0x7f000001, 017700000001) to dotted-quad. Returns null
 * if `host` is not such an encoding.
 */
function numericHostToIPv4(host: string): string | null {
  let n: number;
  if (/^0x[0-9a-f]+$/.test(host)) n = parseInt(host, 16);
  else if (/^0[0-7]+$/.test(host)) n = parseInt(host, 8);
  else if (/^\d+$/.test(host)) n = Number(host);
  else return null;
  if (!Number.isInteger(n) || n < 0 || n > 0xffffffff) return null;
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff].join('.');
}

/** True if a (normalized, bracket-stripped) IPv6 host is in a blocked range. */
function isBlockedIPv6(host: string): boolean {
  if (!host.includes(':')) return false;
  // Loopback ::1 (also matches 0:0:0:0:0:0:0:1).
  if (host === '::1' || /^(0+:){7}0*1$/.test(host)) return true;
  // Unspecified ::
  if (host === '::') return true;
  const first = host.split(':')[0] ?? '';
  const head = parseInt(first, 16);
  if (!Number.isNaN(head)) {
    // ULA fc00::/7 → first hextet 0xfc00..0xfdff (top 7 bits = 1111 110).
    if ((head & 0xfe00) === 0xfc00) return true;
    // Link-local fe80::/10 → top 10 bits = 1111 1110 10.
    if ((head & 0xffc0) === 0xfe80) return true;
  }
  return false;
}

/** True if a normalized host string is on a blocked network. */
function isBlockedHost(rawHost: string): boolean {
  const host = normalizeHost(rawHost);
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (isBlockedIPv6(host)) return true;
  const numeric = numericHostToIPv4(host);
  if (numeric) return isBlockedIPv4(numeric);
  return isBlockedIPv4(host);
}

/**
 * Validate a datasource/redirect URL against SSRF. Parses the URL, enforces an
 * http(s) protocol, and rejects blocked hosts (see module note for coverage).
 * Throws ForbiddenError on any violation.
 */
export function validateDatasourceUrl(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ForbiddenError('datasource_url_invalid');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ForbiddenError('datasource_url_protocol');
  }
  if (isBlockedHost(parsed.hostname)) {
    throw new ForbiddenError('datasource_url_private_network');
  }
}

/**
 * fetch() with manual redirect handling that re-validates each redirect target
 * against SSRF before following it (closes the "public URL 302s to 127.0.0.1"
 * bypass). Mirrors the standard fetch contract for the cases used here.
 */
export async function safeFetch(url: string, init: RequestInit): Promise<Response> {
  let currentUrl = url;
  const MAX_REDIRECTS = 5;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    validateDatasourceUrl(currentUrl);
    const res = await fetch(currentUrl, { ...init, redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return res;
      const next = new URL(location, currentUrl).toString();
      validateDatasourceUrl(next); // re-validate before following
      currentUrl = next;
      continue;
    }
    return res;
  }
  throw new ForbiddenError('datasource_url_too_many_redirects');
}

export interface SystemVars {
  currentUser?: Record<string, unknown>;
  currentDate?: Date;
  reportId?: string;
  reportHash?: string;
  verifyUrl?: string;
}

// ─── Post-fetch transform pipeline (brief §7.3, finding P1-5) ───────────────────
// SAFE, eval-free row transforms. Each unparseable step is skipped (pass-through)
// rather than throwing, so a malformed transform never aborts a report.

function coerce(raw: string): unknown {
  const t = raw.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) return t.slice(1, -1);
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (t === 'null') return null;
  const n = Number(t);
  return t !== '' && !Number.isNaN(n) ? n : t;
}

function applyFilter(rows: Record<string, unknown>[], expr: string): Record<string, unknown>[] {
  const m = /^(.+?)\s*(===|!==|>=|<=|==|!=|>|<)\s*(.+)$/.exec(expr.trim());
  const [, lhsField, op, rhsRaw] = m ?? [];
  if (!lhsField || !op || rhsRaw === undefined) return rows;
  const field = lhsField.trim();
  const rhs = coerce(rhsRaw);
  return rows.filter((row) => {
    const lhs = row[field];
    switch (op) {
      case '===':
      case '==': return lhs === rhs || String(lhs) === String(rhs);
      case '!==':
      case '!=': return !(lhs === rhs || String(lhs) === String(rhs));
      case '>':  return Number(lhs) > Number(rhs);
      case '<':  return Number(lhs) < Number(rhs);
      case '>=': return Number(lhs) >= Number(rhs);
      case '<=': return Number(lhs) <= Number(rhs);
      default:   return true;
    }
  });
}

function applySort(rows: Record<string, unknown>[], expr: string): Record<string, unknown>[] {
  const [field, dir] = expr.trim().split(/\s+/);
  if (!field) return rows;
  const desc = (dir ?? '').toLowerCase() === 'desc';
  return [...rows].sort((a, b) => {
    const av = a[field];
    const bv = b[field];
    if (av == null && bv == null) return 0;
    if (av == null) return desc ? 1 : -1;
    if (bv == null) return desc ? -1 : 1;
    const cmp = typeof av === 'number' && typeof bv === 'number'
      ? av - bv
      : String(av).localeCompare(String(bv));
    return desc ? -cmp : cmp;
  });
}

function applyMap(rows: Record<string, unknown>[], expr: string): Record<string, unknown>[] {
  // Only a safe column copy/rename: `target = source`.
  const m = /^(\w+)\s*=\s*(\w+)$/.exec(expr.trim());
  const [, target, source] = m ?? [];
  if (!target || !source) return rows;
  return rows.map((row) => ({ ...row, [target]: row[source] }));
}

export function applyTransforms(
  rows: Record<string, unknown>[],
  steps: TransformStep[] | undefined,
): Record<string, unknown>[] {
  if (!steps?.length) return rows;
  let out = rows;
  for (const step of steps) {
    if (!step.expression?.trim() && step.type !== 'limit') continue;
    switch (step.type) {
      case 'filter': out = applyFilter(out, step.expression); break;
      case 'sort':   out = applySort(out, step.expression); break;
      case 'map':    out = applyMap(out, step.expression); break;
      case 'limit': {
        const n = parseInt(step.expression, 10);
        if (Number.isInteger(n) && n >= 0) out = out.slice(0, n);
        break;
      }
    }
  }
  return out;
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
  opts: { cache?: boolean } = {},
): Promise<unknown[]> {
  // Cache the resolved rows (Redis, short TTL) keyed by (datasource config, params,
  // userId). On by default; the designer live-preview opts out for freshness.
  const useCache = opts.cache !== false;
  const cacheKey = useCache ? datasourceCacheKey(datasource, params, userId) : '';
  if (useCache) {
    const cached = await readDatasourceCache(cacheKey);
    if (cached) return cached;
  }

  const enriched = injectSystemVars(params, sys);
  const rows = await resolveRawDatasource(datasource, enriched, userId);
  // Apply the post-fetch transform pipeline (filter/map/sort/limit) to the rows
  // that are plain objects; non-object rows pass through unchanged. Calc columns
  // are applied later (resolveTemplateData) so we cache the base rows here.
  const result =
    datasource.transformer?.length && rows.every((r) => r !== null && typeof r === 'object')
      ? applyTransforms(rows as Record<string, unknown>[], datasource.transformer)
      : rows;

  if (useCache) await writeDatasourceCache(cacheKey, result);
  return result;
}

async function resolveRawDatasource(
  datasource: Datasource,
  enriched: Record<string, unknown>,
  userId: string,
): Promise<unknown[]> {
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

      // safeFetch validates the URL (and every redirect target) against SSRF.
      const res = await safeFetch(url, {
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

      const query = datasource.graphqlQuery;
      if (!query) throw new ForbiddenError('missing_graphql_query');

      // Variables: enriched params minus system-injected keys
      const SYSTEM_KEYS = new Set(['currentUser', 'currentDate', 'reportId', 'reportHash', 'verifyUrl']);
      const variables = Object.fromEntries(
        Object.entries(enriched).filter(([k]) => !SYSTEM_KEYS.has(k)),
      );

      // safeFetch validates the URL (and every redirect target) against SSRF.
      const res = await safeFetch(url, {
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
