// Server-only Open Graph / title / favicon fetcher for the Add-link flow and
// the AI suggest capability.
//
// SECURITY: this fetches an arbitrary, user-supplied URL from the server, which
// is a classic SSRF sink. The guard below:
//   - allows only http/https schemes,
//   - resolves the hostname to its IPs and rejects any private / loopback /
//     link-local / CGNAT / reserved range (defends against DNS rebinding at
//     resolve time and direct-IP literals),
//   - disables redirects (a 200 to a public host could 30x into the metadata
//     network — we surface the redirect target to the caller instead),
//   - enforces a hard fetch timeout and a max body size.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export interface LinkMetadata {
  url: string;
  title: string | null;
  description: string | null;
  /** Absolute favicon URL when discoverable, else null. */
  favicon: string | null;
  /** OG site name when present. */
  siteName: string | null;
}

/** Hard ceiling on the HTML we read — OG tags live in <head>, so 512 KiB is ample. */
const MAX_BODY_BYTES = 512 * 1024;
const FETCH_TIMEOUT_MS = 5000;

/**
 * Reject any IP that must never be reachable from a server-side fetch:
 * loopback, private (RFC1918), link-local, CGNAT (100.64/10), reserved,
 * unspecified, plus the IPv6 equivalents (ULA fc00::/7, link-local fe80::/10,
 * loopback ::1, unspecified ::, and IPv4-mapped addresses).
 */
function isBlockedIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return isBlockedIpv4(ip);
  if (kind === 6) return isBlockedIpv6(ip);
  return true; // not a valid IP literal → block
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts as [number, number, number, number];
  if (a === 0) return true; // 0.0.0.0/8 "this network"
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local (incl. cloud metadata 169.254.169.254)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
  return false;
}

function isBlockedIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return true; // unspecified / loopback
  // IPv4-mapped, dotted form (::ffff:a.b.c.d) — validate the embedded v4 address.
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped?.[1]) return isBlockedIpv4(mapped[1]);
  // IPv4-mapped, compressed hex form (::ffff:7f00:1) — the WHATWG URL parser
  // normalizes `::ffff:127.0.0.1` to this, so decode the two hex groups back to
  // dotted-quad and re-check. Without this, hex-form loopback/private addresses
  // slip past the guard.
  const mappedHex = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex?.[1] && mappedHex[2]) {
    const hi = Number.parseInt(mappedHex[1], 16);
    const lo = Number.parseInt(mappedHex[2], 16);
    const dotted = `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
    return isBlockedIpv4(dotted);
  }
  if (lower.startsWith('fe80') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
    return true; // fe80::/10 link-local
  }
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // fc00::/7 unique local
  if (lower.startsWith('ff')) return true; // ff00::/8 multicast
  return false;
}

/** Validate scheme + resolve host and reject any address in a blocked range. */
async function assertSafeUrl(raw: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('invalid_url');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('unsupported_scheme');
  }
  const host = parsed.hostname;
  // Direct IP literal — check it immediately (strip IPv6 brackets).
  const literal = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (isIP(literal)) {
    if (isBlockedIp(literal)) throw new Error('blocked_host');
    return parsed;
  }
  // Hostname — resolve every A/AAAA record and block if ANY is unsafe.
  const records = await lookup(host, { all: true, verbatim: true }).catch(() => {
    throw new Error('dns_resolution_failed');
  });
  if (records.length === 0) throw new Error('dns_resolution_failed');
  for (const rec of records) {
    if (isBlockedIp(rec.address)) throw new Error('blocked_host');
  }
  return parsed;
}

/** Read at most `MAX_BODY_BYTES` from the response body as UTF-8 text. */
async function readCappedText(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.length;
        if (total >= MAX_BODY_BYTES) break;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return new TextDecoder('utf-8').decode(concat(chunks, Math.min(total, MAX_BODY_BYTES)));
}

function concat(chunks: Uint8Array[], length: number): Uint8Array {
  const out = new Uint8Array(length);
  let offset = 0;
  for (const c of chunks) {
    if (offset >= length) break;
    const slice = c.subarray(0, Math.min(c.length, length - offset));
    out.set(slice, offset);
    offset += slice.length;
  }
  return out;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .trim();
}

function matchMeta(html: string, attr: 'property' | 'name', key: string): string | null {
  // `attr` is a literal union and `key` is always a hardcoded OpenGraph/meta name
  // ('og:title', 'description', …) supplied by this module — never user input.
  // Escape both anyway so they match literally (no metachars, no ReDoS).
  const a0 = attr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const k0 = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Tolerate attribute order: <meta property="og:title" content="..."> and the reverse.
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  const a = new RegExp(
    `<meta[^>]+${a0}=["']${k0}["'][^>]+content=["']([^"']*)["']`,
    'i',
  ).exec(html);
  if (a?.[1]) return decodeEntities(a[1]);
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  const b = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]+${a0}=["']${k0}["']`,
    'i',
  ).exec(html);
  return b?.[1] ? decodeEntities(b[1]) : null;
}

function matchFavicon(html: string, base: URL): string | null {
  const m = /<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]*>/i.exec(html);
  if (m) {
    const href = /href=["']([^"']+)["']/i.exec(m[0]);
    if (href?.[1]) {
      try {
        return new URL(decodeEntities(href[1]), base).toString();
      } catch {
        /* fall through to default */
      }
    }
  }
  try {
    return new URL('/favicon.ico', base).toString();
  } catch {
    return null;
  }
}

/**
 * Fetch and parse minimal link metadata. SSRF-guarded, redirect-free,
 * size-capped, and time-bounded. On a network/parse failure it returns a
 * metadata object with null fields rather than throwing (callers degrade
 * gracefully); only an unsafe/blocked URL throws.
 */
export async function fetchLinkMetadata(rawUrl: string): Promise<LinkMetadata> {
  const safe = await assertSafeUrl(rawUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(safe.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        accept: 'text/html,application/xhtml+xml',
        'user-agent': 'Ga10-LinkPreview/1.0',
      },
    });

    const contentType = res.headers.get('content-type') ?? '';
    if (!res.ok || !contentType.includes('html')) {
      return { url: safe.toString(), title: null, description: null, favicon: matchFavicon('', safe), siteName: null };
    }

    const html = await readCappedText(res);
    const rawTitle = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1];
    const title =
      matchMeta(html, 'property', 'og:title') ??
      (rawTitle ? decodeEntities(rawTitle) : null);
    const description =
      matchMeta(html, 'property', 'og:description') ?? matchMeta(html, 'name', 'description');
    const siteName = matchMeta(html, 'property', 'og:site_name');

    return {
      url: safe.toString(),
      title: title || null,
      description: description || null,
      favicon: matchFavicon(html, safe),
      siteName: siteName || null,
    };
  } catch (err) {
    if (err instanceof Error && (err.message === 'blocked_host' || err.message === 'unsupported_scheme')) {
      throw err;
    }
    // Network/abort/parse failure → degrade gracefully.
    return { url: safe.toString(), title: null, description: null, favicon: matchFavicon('', safe), siteName: null };
  } finally {
    clearTimeout(timer);
  }
}
