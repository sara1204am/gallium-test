---
name: redis
description: Redis 7 + ioredis v5.10.1 client used by Gallium. Use when working with BullMQ queues, rate-limiting, casbin policy reload, pub/sub, distributed locks, or session/state. Covers connection pooling, pipelines, Lua scripts, and the pin override (ioredis 5.10.1) forced in package.json pnpm.overrides.
license: MIT
metadata:
  author: redis
  version: "5.10"
---

# Redis (ioredis v5.10.1)

The project pins `ioredis@5.10.1` via `pnpm.overrides` to keep bullmq's `Queue.add()` generics stable across installs. Always use that exact major+minor; mixing `5.10` and `5.11` breaks typecheck repo-wide.

## Connection

```ts
// apps/web/src/server/redis.ts
import IORedis from 'ioredis'

export const redis = new IORedis(process.env.REDIS_URL!, {
  maxRetriesPerRequest: null, // REQUIRED for BullMQ workers
  enableReadyCheck: true,
  lazyConnect: false,
})
```

- For BullMQ workers: `maxRetriesPerRequest: null` (BullMQ uses its own retry model).
- For app code: defaults are fine.

## Use Cases in This Project

| Use case | Pattern |
|---|---|
| BullMQ jobs | `new IORedis(url, { maxRetriesPerRequest: null })` |
| Rate limit | `INCR` + `EXPIRE` (sliding window via Lua) |
| Casbin policy reload | `SUBSCRIBE`/`PUBLISH` on `casbin:reload` channel |
| Session / portal state | `SET key value EX seconds` + `GET` |
| Idempotency keys | `SET key value NX EX 86400` |

## Rate-Limit Sliding Window (canonical)

```ts
export async function rateLimit(key: string, limit: number, windowSec: number) {
  const now = Date.now()
  const cutoff = now - windowSec * 1000
  const tx = redis.multi()
  tx.zremrangebyscore(key, 0, cutoff)
  tx.zadd(key, now, `${now}-${Math.random()}`)
  tx.zcard(key)
  tx.expire(key, windowSec)
  const [, , , count] = (await tx.exec())!.map(([_, v]) => v) as [unknown, unknown, unknown, number]
  return count > limit
}
```

## Casbin Reload (canonical)

```ts
// writer
await redis.publish('casbin:reload', JSON.stringify({ policySet: 'main' }))

// subscriber (apps/worker)
const sub = new IORedis(process.env.REDIS_URL!)
sub.subscribe('casbin:reload')
sub.on('message', async (channel, message) => {
  const { policySet } = JSON.parse(message)
  await enforcer.loadPolicy()
})
```

## Anti-Patterns

1. **Two IORedis versions** — guaranteed by pnpm `overrides`. Don't try to "fix" it.
2. **`maxRetriesPerRequest: null` for app code** — only BullMQ workers need this. App code: let it retry.
3. **Big keys** (>1MB) — blocks the event loop; use streams or hash.
4. **Fire-and-forget pipeline** — use `.multi().exec()` for atomicity.
5. **`KEYS *`** — O(N) blocking; use `SCAN`.

## Lua Scripts (cheat sheet)

Eval a script:

```ts
const setIfNotExists = redis.defineCommand('setIfNotExists', { numberOfKeys: 1, lua: `
  if redis.call("EXISTS", KEYS[1]) == 1 then return 0 end
  redis.call("SET", KEYS[1], ARGV[1])
  return 1
` })
const ok = await (redis as any).setIfNotExists('lock:x', '1', 'EX', 5)
```

## Reference

- https://github.com/redis/ioredis
- https://redis.io/docs/latest/commands/
- Project: `apps/web/src/server/redis.ts`, `apps/worker/src/redis.ts`
