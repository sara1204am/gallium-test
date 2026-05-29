import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The SSRF guard resolves hostnames via node:dns/promises; mock it so the
// suite is hermetic (no real DNS) and we can drive every branch deterministically.
vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(),
}));

import { lookup } from 'node:dns/promises';
import { fetchLinkMetadata } from './link-metadata';

const mockLookup = vi.mocked(lookup);

/** Make `node:dns/promises#lookup({ all: true })` resolve to the given IPs. */
function resolveTo(...ips: string[]): void {
  mockLookup.mockResolvedValue(
    ips.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })) as never,
  );
}

/** A minimal Response with an HTML body, as a getReader()-capable stream. */
function htmlResponse(html: string, init?: { ok?: boolean; contentType?: string }): Response {
  const bytes = new TextEncoder().encode(html);
  let sent = false;
  const body = {
    getReader() {
      return {
        async read() {
          if (sent) return { done: true, value: undefined };
          sent = true;
          return { done: false, value: bytes };
        },
        async cancel() {
          /* noop */
        },
      };
    },
  };
  return {
    ok: init?.ok ?? true,
    headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? init?.contentType ?? 'text/html; charset=utf-8' : null) },
    body,
  } as unknown as Response;
}

beforeEach(() => {
  mockLookup.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('link-metadata SSRF guard — scheme', () => {
  it('rejects non-http(s) schemes', async () => {
    await expect(fetchLinkMetadata('ftp://example.com/x')).rejects.toThrow('unsupported_scheme');
    await expect(fetchLinkMetadata('file:///etc/passwd')).rejects.toThrow('unsupported_scheme');
    await expect(fetchLinkMetadata('gopher://example.com')).rejects.toThrow('unsupported_scheme');
    expect(mockLookup).not.toHaveBeenCalled();
  });

  it('rejects a malformed URL', async () => {
    await expect(fetchLinkMetadata('not a url')).rejects.toThrow('invalid_url');
  });
});

describe('link-metadata SSRF guard — direct IP literals', () => {
  const fetchSpy = () => vi.spyOn(globalThis, 'fetch');

  it('blocks IPv4 loopback (127.0.0.1)', async () => {
    await expect(fetchLinkMetadata('http://127.0.0.1/')).rejects.toThrow('blocked_host');
  });

  it('blocks the cloud metadata endpoint (169.254.169.254)', async () => {
    await expect(fetchLinkMetadata('http://169.254.169.254/latest/meta-data/')).rejects.toThrow(
      'blocked_host',
    );
  });

  it('blocks RFC1918 private ranges (10.x, 172.16-31.x, 192.168.x)', async () => {
    await expect(fetchLinkMetadata('http://10.0.0.5/')).rejects.toThrow('blocked_host');
    await expect(fetchLinkMetadata('http://172.16.0.1/')).rejects.toThrow('blocked_host');
    await expect(fetchLinkMetadata('http://192.168.1.1/')).rejects.toThrow('blocked_host');
  });

  it('blocks CGNAT (100.64.0.0/10) and "this network" (0.0.0.0)', async () => {
    await expect(fetchLinkMetadata('http://100.64.0.1/')).rejects.toThrow('blocked_host');
    await expect(fetchLinkMetadata('http://0.0.0.0/')).rejects.toThrow('blocked_host');
  });

  it('blocks IPv6 loopback (::1) and link-local (fe80::)', async () => {
    await expect(fetchLinkMetadata('http://[::1]/')).rejects.toThrow('blocked_host');
    await expect(fetchLinkMetadata('http://[fe80::1]/')).rejects.toThrow('blocked_host');
  });

  // Regression guard for a fixed SSRF bypass: `new URL('http://[::ffff:127.0.0.1]/')`
  // normalizes the host to the compressed-hex form `::ffff:7f00:1`. The guard now
  // decodes hex-form IPv4-mapped addresses back to dotted-quad before checking, so
  // loopback/private hosts in this form are blocked (was previously a bypass).
  it('blocks hex-normalized IPv4-mapped IPv6 loopback (::ffff:7f00:1)', async () => {
    await expect(fetchLinkMetadata('http://[::ffff:127.0.0.1]/')).rejects.toThrow('blocked_host');
  });

  it('blocks hex-normalized IPv4-mapped IPv6 private address', async () => {
    // ::ffff:10.0.0.1 → ::ffff:a00:1
    await expect(fetchLinkMetadata('http://[::ffff:10.0.0.1]/')).rejects.toThrow('blocked_host');
  });

  it('does not resolve DNS for a direct IP literal', async () => {
    await expect(fetchLinkMetadata('http://127.0.0.1/')).rejects.toThrow('blocked_host');
    expect(mockLookup).not.toHaveBeenCalled();
  });

  it('does not call fetch when the host is blocked', async () => {
    const spy = fetchSpy();
    await expect(fetchLinkMetadata('http://10.0.0.1/')).rejects.toThrow('blocked_host');
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('link-metadata SSRF guard — DNS resolution', () => {
  it('blocks a public hostname that resolves to a private IP (DNS rebinding defense)', async () => {
    resolveTo('10.0.0.5');
    await expect(fetchLinkMetadata('http://rebind.evil.test/')).rejects.toThrow('blocked_host');
  });

  it('blocks when ANY resolved record is unsafe (mixed public/private)', async () => {
    resolveTo('93.184.216.34', '169.254.169.254');
    await expect(fetchLinkMetadata('http://mixed.test/')).rejects.toThrow('blocked_host');
  });

  it('throws dns_resolution_failed when the host does not resolve', async () => {
    mockLookup.mockResolvedValue([] as never);
    await expect(fetchLinkMetadata('http://nxdomain.test/')).rejects.toThrow('dns_resolution_failed');
  });

  it('throws dns_resolution_failed when lookup rejects', async () => {
    mockLookup.mockRejectedValue(new Error('ENOTFOUND'));
    await expect(fetchLinkMetadata('http://broken.test/')).rejects.toThrow('dns_resolution_failed');
  });
});

describe('link-metadata — happy path + parsing', () => {
  it('fetches with redirects disabled and parses OG metadata for a public host', async () => {
    resolveTo('93.184.216.34');
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      htmlResponse(
        `<html><head>
           <title>Fallback</title>
           <meta property="og:title" content="Example &amp; Co" />
           <meta property="og:description" content="A description" />
           <meta property="og:site_name" content="Example" />
           <link rel="icon" href="/icon.png" />
         </head></html>`,
      ),
    );
    const meta = await fetchLinkMetadata('https://example.com/page');

    expect(spy).toHaveBeenCalledTimes(1);
    const init = spy.mock.calls[0]?.[1];
    expect(init?.redirect).toBe('manual');
    expect(init?.signal).toBeInstanceOf(AbortSignal);

    expect(meta.title).toBe('Example & Co');
    expect(meta.description).toBe('A description');
    expect(meta.siteName).toBe('Example');
    expect(meta.favicon).toBe('https://example.com/icon.png');
  });

  it('degrades to null fields (no throw) on a network error for a safe host', async () => {
    resolveTo('93.184.216.34');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network down'));
    const meta = await fetchLinkMetadata('https://example.com/');
    expect(meta.title).toBeNull();
    expect(meta.description).toBeNull();
    expect(meta.url).toBe('https://example.com/');
  });

  it('degrades when the response is not HTML', async () => {
    resolveTo('93.184.216.34');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      htmlResponse('binary', { contentType: 'application/octet-stream' }),
    );
    const meta = await fetchLinkMetadata('https://example.com/file.bin');
    expect(meta.title).toBeNull();
    // favicon still defaults to /favicon.ico for the base.
    expect(meta.favicon).toBe('https://example.com/favicon.ico');
  });
});

describe('link-metadata — timeout / abort', () => {
  it('passes an AbortSignal so the fetch is time-bounded', async () => {
    resolveTo('93.184.216.34');
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(((_url: string, init?: RequestInit) => {
      // Simulate the abort firing → returns null fields, no throw.
      return Promise.reject(
        Object.assign(new Error('aborted'), { name: 'AbortError', signal: init?.signal }),
      );
    }) as typeof fetch);
    const meta = await fetchLinkMetadata('https://slow.example.com/');
    expect(spy.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    expect(meta.title).toBeNull();
  });

  it('caps the body read at the configured maximum', async () => {
    resolveTo('93.184.216.34');
    // A body far larger than MAX_BODY_BYTES (512 KiB). The reader yields it in
    // one chunk; the cap logic must stop after the first read and still parse
    // the <title> that lives near the start.
    const head = '<html><head><title>Capped</title></head><body>';
    const huge = head + 'x'.repeat(2 * 1024 * 1024);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(htmlResponse(huge));
    const meta = await fetchLinkMetadata('https://big.example.com/');
    expect(meta.title).toBe('Capped');
  });
});
