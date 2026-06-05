// FetchTransport — the worker's HTTP implementation of the engine `Transport`
// (SYN-004). Lives outside the worker entry so it can be unit-tested and so the
// engine core stays `fetch`-free.
//
// Requests carry `credentials: 'include'` (the session cookie rides along to
// the worker's fetch) and the caller-supplied headers. The engine adds
// `X-Worker-Request: 1` and `X-Sync-Version: 2`; the `/api/sync/*` routes skip
// CSRF for worker requests (01-REQUIREMENTS §Security), so no CSRF token is
// attached here.
import type { Transport, TransportResponse } from './sync-engine.core';

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export class FetchTransport implements Transport {
  async post(
    path: string,
    body: unknown,
    headers?: Record<string, string>,
  ): Promise<TransportResponse> {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      credentials: 'include',
    });
    return { status: res.status, body: await parseBody(res) };
  }

  async get(path: string, headers?: Record<string, string>): Promise<TransportResponse> {
    const res = await fetch(path, {
      method: 'GET',
      headers: { ...headers },
      credentials: 'include',
    });
    return { status: res.status, body: await parseBody(res) };
  }
}
