---
name: casbin
description: Casbin RBAC/ABAC authorization for Gallium (casbin + casbin-prisma-adapter). Use when designing or auditing permission policy (role/action/resource), enforcing access in a Next.js Route Handler / Server Action / worker job, wiring the casbin-prisma-adapter with the existing Prisma schema, or implementing policy hot-reload via Redis pub/sub.
license: MIT
metadata:
  author: casbin
  version: "5.34"
---

# Casbin

The project uses `casbin@5.34` + `casbin-prisma-adapter@1.9` to authorize API routes, server actions, and worker jobs. There are **two** token audiences (`aud:"staff"` and `aud:"portal"`) that need separate enforcers in some paths.

## When to Apply

- Adding a new API route or server action that mutates data.
- Auditing a route that already exists and might be missing an enforcement.
- Adding a new role or new resource type to the policy.
- Building middleware that wraps Next.js Route Handlers.
- Adding a background job that should respect a permission.

## Model (existing in repo)

`apps/web/prisma/casbin/model.conf` (RBAC with domains — the project uses `sub, dom, obj, act`).

`apps/web/prisma/casbin/policy.csv` holds the live rules. **Edit with the policy admin UI, not by hand.**

## Initialize the Enforcer (the right way)

```ts
// apps/web/src/server/auth/enforcer.ts
import { newEnforcer, Enforcer } from 'casbin'
import { PrismaAdapter } from 'casbin-prisma-adapter'
import path from 'node:path'
import { prisma } from '@/server/prisma'

let enforcer: Enforcer | null = null

export async function getEnforcer(): Promise<Enforcer> {
  if (enforcer) return enforcer
  const adapter = await PrismaAdapter.newAdapter(prisma)
  enforcer = await newEnforcer(
    path.join(process.cwd(), 'prisma/casbin/model.conf'),
    adapter,
  )
  return enforcer
}
```

Singleton pattern. Don't re-instantiate per request.

## Enforce in a Route Handler

```ts
// apps/web/src/app/api/beneficiaries/[id]/route.ts
import { getEnforcer } from '@/server/auth/enforcer'
import { withStaffAuth } from '@/server/http/with-staff-auth'

export const GET = withStaffAuth(async (req, { user, params }) => {
  const enforcer = await getEnforcer()
  const allowed = await enforcer.enforce(user.id, 'staff', `beneficiary:${params.id}`, 'read')
  if (!allowed) return new Response('Forbidden', { status: 403 })
  // ... actual logic
})
```

## Enforce in a Server Action

```ts
'use server'
import { getEnforcer } from '@/server/auth/enforcer'
import { verifySession } from '@/server/auth/session'

export async function deleteBeneficiary(id: string) {
  const session = await verifySession()
  if (!session) throw new Error('Unauthorized')
  const enforcer = await getEnforcer()
  const allowed = await enforcer.enforce(session.user.id, 'staff', `beneficiary:${id}`, 'delete')
  if (!allowed) throw new Error('Forbidden')
  // ... actual delete
}
```

## Hot-Reload Policy via Redis

The `apps/web` admin endpoint publishes to Redis; `apps/worker` re-loads.

```ts
// admin endpoint
import { redis } from '@/server/redis'
await redis.publish('casbin:reload', JSON.stringify({ policySet: 'main' }))

// worker subscriber
import IORedis from 'ioredis'
const sub = new IORedis(process.env.REDIS_URL!)
sub.subscribe('casbin:reload')
sub.on('message', async () => {
  const enforcer = await getEnforcer()
  await enforcer.loadPolicy()
})
```

## Portal vs Staff — separate audiences

`with-portal-auth.ts` and `with-staff-auth.ts` produce two different `aud` claims. The enforcer `dom` field is set to the audience:

- `enforce(userId, 'staff', obj, act)` for staff
- `enforce(beneficiaryId, 'portal', obj, act)` for portal

Never mix — a portal token must never reach a staff-protected route.

## Anti-Patterns

1. **Calling `newEnforcer` per request** — load once, reuse.
2. **Forgetting the `dom` field** — RBAC-with-domains needs 4 args, not 3.
3. **Editing `policy.csv` by hand** — use the admin UI; otherwise the DB and the file drift.
4. **Trusting the JWT `aud` for authorization** — `aud` identifies the audience, not the permission. Still call `enforce`.
5. **Caching `enforce` results** keyed only by user — invalidate on policy reload.

## Reference

- https://casbin.io/docs/en/overview
- https://casbin.io/docs/en/supported-models (RBAC with domains)
- Project: `apps/web/src/server/auth/enforcer.ts`, `prisma/casbin/`
