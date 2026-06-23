---
name: authjs-jose
description: jose v5 JWT for Gallium — staff/portal audience separation. Use when issuing a new token, verifying a token, rotating keys, building middleware (with-staff-auth / with-portal-auth), adding a new audience, or debugging 401/403. Covers HS256/RS256, the jwks pattern, refresh tokens, and the project's rule: aud:"portal" never reaches a staff route and vice versa.
license: MIT
metadata:
  author: panva
  version: "5.0"
---

# jose v5 (JWT)

The project uses **`jose@5.9.6`** to sign and verify JWTs. Tokens are `httpOnly` cookies. Two distinct audiences exist:

- `aud: "staff"` — staff web app, validated by `with-staff-auth`.
- `aud: "portal"` — beneficiary portal, validated by `with-portal-auth`.

Cross-audience access is **rejected at the JWT layer** — never trust the audience to be correct.

## When to Use

- Add a new protected route (use `with-staff-auth` or `with-portal-auth`).
- Issue a token after login.
- Refresh an expiring token.
- Rotate the signing key.
- Add a new claim to the payload.

## Signing Key

Stored in env:

```bash
# .env (NEVER commit)
JWT_PRIVATE_KEY_BASE64=...
JWT_PUBLIC_KEY_BASE64=...
JWT_KEY_ID=2026-Q2
```

Use **RS256** (asymmetric) so the worker (verify-only) doesn't need the private key. The web app signs, everyone else verifies with the public key.

## Issue a Token

```ts
// apps/web/src/server/auth/jwt.ts
import { SignJWT, importPKCS8 } from 'jose'

const PRIVATE_KEY = await importPKCS8(process.env.JWT_PRIVATE_KEY_BASE64!, 'RS256')

export async function signStaffJwt(payload: { userId: string; role: string }) {
  return new SignJWT({ role: payload.role })
    .setProtectedHeader({ alg: 'RS256', kid: process.env.JWT_KEY_ID! })
    .setSubject(payload.userId)
    .setAudience('staff')
    .setIssuer('ga10')
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(PRIVATE_KEY)
}
```

## Verify a Token

```ts
import { jwtVerify, importSPKI } from 'jose'

const PUBLIC_KEY = await importSPKI(process.env.JWT_PUBLIC_KEY_BASE64!, 'RS256')

export async function verifyStaffJwt(token: string) {
  const { payload } = await jwtVerify(token, PUBLIC_KEY, {
    audience: 'staff',
    issuer: 'ga10',
  })
  return payload // { sub, role, iat, exp, iss, aud }
}
```

## Middleware (with-staff-auth / with-portal-auth)

```ts
// apps/web/src/server/http/with-staff-auth.ts
import { cookies } from 'next/headers'
import { verifyStaffJwt } from '@/server/auth/jwt'

export function withStaffAuth<T>(handler: (req: Request, ctx: { user: { id: string; role: string } } & T) => Promise<Response>) {
  return async (req: Request, ctx: T) => {
    const token = (await cookies()).get('staff_token')?.value
    if (!token) return new Response('Unauthorized', { status: 401 })
    try {
      const claims = await verifyStaffJwt(token)
      return handler(req, { ...ctx, user: { id: claims.sub!, role: (claims as any).role } })
    } catch {
      return new Response('Forbidden', { status: 403 })
    }
  }
}
```

The portal equivalent uses `verifyPortalJwt` and a different cookie name + audience.

## Refresh Tokens

The project uses **rolling sessions** (no separate refresh token in the DB). When `exp` is within 5 minutes, the auth handler re-issues and re-sets the cookie. CSRF is handled by the same-site cookie + double-submit token for state-changing requests.

## Key Rotation

```ts
const KEYS = [
  { kid: '2026-Q2', publicKey: PUBLIC_KEY_2026Q2 },
  { kid: '2026-Q1', publicKey: PUBLIC_KEY_2026Q1 }, // keep for grace period
]

export async function verifyStaffJwt(token: string) {
  const { payload, protectedHeader } = await jwtVerify(token, KEYS, { audience: 'staff', issuer: 'ga10' })
  return payload
}
```

`jwtVerify` accepts a `KeyLike | Uint8Array` **or** an array of them — the `kid` in the header picks the right one.

## Anti-Patterns

1. **`HS256` with a shared secret** — anyone with the secret can mint tokens. Use RS256.
2. **Trusting the audience without re-verification** — the JWT layer must `setAudience` on issue **and** pass `audience:` on verify. Two different values for portal/staff.
3. **Long-lived tokens** — 15 minutes for staff, 30 minutes for portal (longer session, less sensitive data).
4. **Storing the JWT in localStorage** — `httpOnly` cookies only.
5. **No `issuer` check** — always set and verify `iss`.
6. **Logging claims** — `sub` is PII; redact.

## Reference

- https://github.com/panva/jose
- https://datatracker.ietf.org/doc/html/rfc7519
- Project: `apps/web/src/server/auth/jwt.ts`, `apps/web/src/server/http/with-staff-auth.ts`, `apps/web/src/server/http/with-portal-auth.ts`
