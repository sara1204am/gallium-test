// Client-side helpers for reading auth state from the cookie store without
// triggering a network round-trip. The browser cannot verify a JWT signature
// (no Web Crypto in the right shape cheaply) — the server re-verifies on
// every request — but it can read the `iat`/`exp` of the access token to
// decide whether it's worth trying a silent refresh first.
export function readAccessTokenCookie(): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'ga10_token') return decodeURIComponent(rest.join('='));
  }
  return null;
}

export function jwtAgeSec(cookie: string): number | null {
  const parts = cookie.split('.');
  const payloadPart = parts[1];
  if (!payloadPart) return null;
  try {
    const payload = JSON.parse(
      atob(payloadPart.replace(/-/g, '+').replace(/_/g, '/')),
    );
    return typeof payload.iat === 'number' ? Math.floor(Date.now() / 1000) - payload.iat : null;
  } catch {
    return null;
  }
}
