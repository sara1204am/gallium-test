---
paths:
  - "apps/web/src/server/**/*.ts"
  - "apps/web/src/app/api/**/*.ts"
  - "apps/web/src/middleware.ts"
  - "apps/web/next.config.ts"
---

# Security Rules (OWASP Top 10 aligned)

## Headers (next.config.ts)

```
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
X-Content-Type-Options: nosniff
X-Frame-Options: DENY    (or ALLOW-FROM via iframe-allowlist)
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(self), geolocation=(self)
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; ... (tune in Phase 1)
```

## Input Validation

- ALL Route Handler input (body, query, params, headers used) passes through Zod.
- Reject unknown fields with `z.object({...}).strict()`.
- Coerce numbers/dates with `z.coerce.*`. Never `parseInt` by hand.

## Output Encoding

- React escapes by default. Avoid `dangerouslySetInnerHTML`.
- If unavoidable: pass through `isomorphic-dompurify` first.

## SQL / NoSQL Injection

- Prisma parameterizes by default.
- For raw SQL, ALWAYS use `Prisma.sql\`...\`` template tags. Never string-concat.

## Auth

- See `auth-acl.md`.
- Rate-limit `/api/auth/login`: 5 req/min/IP. Use `rate-limiter-flexible` + Redis. (Legacy mounted at `/api/user/login`; new system mounts at `/api/auth/login` per `API_INVENTORY.md`.)
- Lockout after 10 failed logins/email per hour.
- Password policy: ≥12 chars, ≥1 number, ≥1 symbol, no breach (zxcvbn score ≥3).

## Sensitive Data

- bcryptjs (cost 12) for passwords.
- AES-GCM (Web Crypto) for client-side encrypted storage.
- Never log: passwords, tokens, full beneficiary PII (name+DoB combo), signatures.

## CSRF

- Double-submit cookie pattern. See `auth-acl.md`.

## File Uploads

- Always validate mime type AND magic bytes (`file-type` library).
- Reject executables, scripts, oversized files.
- Run virus scan as background job.

## Redirects

- `next` query param for post-login: validate it's same-origin.

## Dependencies

- `pnpm audit` weekly; fix high/critical immediately.
- Pin major versions in `package.json`; renovate-bot for minors.

## Secrets

- `.env` git-ignored. `.env.example` committed.
- In prod, secrets from a vault (k8s secret, Doppler, AWS Parameter Store).
- Never log `process.env`.

## Errors

- Production: return generic `{ error: { code: 'internal' } }`. Detailed messages only in dev.
- Stack traces only in logs, never in HTTP responses.

## Logging

- pino with redaction of fields: `password`, `token`, `authorization`, `cookie`, `mfaSecretEnc`, `verificationToken`.

## NEVER

- Never disable Next.js built-in protections.
- Never trust the client. Re-check authorization in the service, not just middleware.
- Never store secrets in cookies (only in httpOnly + Secure + signed JWT).
