---
paths:
  - "apps/web/src/server/**/*.ts"
  - "apps/web/src/app/api/**/*.ts"
  - "apps/web/src/middleware.ts"
---

# Server Layer Rules

Three layers, in order: **Controller (Route Handler) → Service → Repository (Prisma)**.

## Route Handler (Controller)

- Lives in `apps/web/src/app/api/**/route.ts`.
- Thin: parse + validate (Zod) → call service → format response.
- ALWAYS validate the body/query/params with a Zod schema imported from `src/server/http/schemas/`.
- Use the `withAuth(handler, { roles? })` wrapper for protected routes.
- Use `json(data, status?)` and `error(status, code, details?)` from `src/server/http/response.ts`.
- Errors from services bubble up as typed errors; the wrapper maps them to HTTP.
- Never import Prisma directly. Always go through a service.

## Service

- Lives in `apps/web/src/server/services/`.
- One class per domain entity (or feature). Constructor receives the request context (`{ user, prisma, redis, logger }`).
- Returns plain objects (DTOs). Never returns Prisma's raw types if they leak relations.
- Throws typed errors (`NotFoundError`, `ConflictError`, etc.) from `src/server/http/errors.ts`.
- Pure business logic. No HTTP knowledge.

## Repository

- Lives in `apps/web/src/server/repositories/`.
- ONE file per Prisma model.
- Functions take a `PrismaClient` (or transaction) as first arg.
- Returns Prisma types. Mapping to DTOs happens in the service.
- Encapsulates complex queries (`include`, `where`, `orderBy` patterns).

## Dependency Injection

- No DI framework. Pass the context object explicitly.
- `getRequestContext(req)` (in `src/server/http/context.ts`) builds it once per request.

## Errors

```typescript
// src/server/http/errors.ts
export class HttpError extends Error {
  constructor(public status: number, public code: string, public details?: unknown) {
    super(code);
  }
}
export class NotFoundError extends HttpError { constructor(...) { super(404, 'not_found', ...); } }
export class ConflictError extends HttpError { constructor(...) { super(409, 'conflict', ...); } }
export class ForbiddenError extends HttpError { constructor(...) { super(403, 'forbidden', ...); } }
export class ValidationError extends HttpError { constructor(...) { super(400, 'invalid', ...); } }
```

## Logging

- Use `logger` from context (pino).
- Include `requestId` (set by middleware) in every log line.
- Never log secrets, tokens, passwords, full beneficiary PII.

## Performance

- Use `prisma.$transaction([...])` for multi-write atomicity.
- For read-heavy endpoints, cache via `redis` with a per-endpoint TTL.
- Paginate: never return >100 records without paging.

## NEVER

- Never put business logic in a Route Handler.
- Never import a server module from a `'use client'` file.
- Never expose Prisma errors raw — wrap them.
