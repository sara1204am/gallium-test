---
description: Add a single REST API endpoint (Route Handler).
---

# Add API Endpoint

## Inputs

- Path (e.g. `/api/beneficiary/[id]`).
- Method(s).
- Input schema (Zod).
- Output shape.
- Required role(s).

## Steps

1. Create file at `apps/web/src/app/api/<path>/route.ts` from `_templates/route-handler.template.ts`.
2. Define Zod schema in `apps/web/src/server/http/schemas/<module>.ts`.
3. Implement service method in `src/server/services/<module>.service.ts`.
4. Use `withAuth(handler, { roles: [...] })`.
5. CSRF: enabled by default for mutations.
6. Add OpenAPI annotation if doc generation enabled (Phase 4).
7. Add integration test `route.test.ts`.
8. If endpoint is meant to replace a Fastify route, update `nginx.conf.example` map.

## Rules

- `server-layer.md`
- `security.md`
- `auth-acl.md`
- `testing.md`

## Validation

- 200 happy path.
- 400 on bad input.
- 401 without auth.
- 403 without role.
- 429 under load.
