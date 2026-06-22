---
name: websockets-ws
description: Raw `ws` v8 library for WebSockets in Gallium (server in apps/worker, client in apps/web). Use when designing a real-time channel (notifications, live updates, job progress, presence), wiring JWT auth on `connection`, handling heartbeats, backpressure, or reconnect with exponential backoff. Covers the project pattern: typed events over JSON with a discriminated-union schema in packages/shared.
license: MIT
metadata:
  author: websockets
  version: "8.0"
---

# WebSockets (raw `ws`)

The project uses the **raw `ws` library** — no socket.io. Server lives in `apps/worker`, client in `apps/web`. Events are JSON with a discriminated union.

## When to Use

- Real-time notifications (job done, message received, online status).
- Live updates (dashboard counters, document collaboration).
- Server-to-client push from a worker job (e.g. Whisper progress).

## Protocol (shared)

```ts
// packages/shared/src/ws/events.ts
import { z } from 'zod'

export const WsEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('job.progress'), jobId: z.string(), progress: z.number() }),
  z.object({ type: z.literal('notification.new'), id: z.string(), title: z.string(), body: z.string() }),
  z.object({ type: z.literal('presence.update'), userId: z.string(), online: z.boolean() }),
  z.object({ type: z.literal('pong'), t: z.number() }),
])
export type WsEvent = z.infer<typeof WsEvent>

export const WsClientMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ping'), t: z.number() }),
  z.object({ type: z.literal('subscribe'), channel: z.enum(['jobs', 'notifications', 'presence']) }),
  z.object({ type: z.literal('unsubscribe'), channel: z.enum(['jobs', 'notifications', 'presence']) }),
])
export type WsClientMessage = z.infer<typeof WsClientMessage>
```

Validate every incoming/outgoing frame with Zod. Don't trust raw strings.

## Server (apps/worker)

```ts
// apps/worker/src/ws/server.ts
import { WebSocketServer, WebSocket } from 'ws'
import { verifyJwt } from '@/auth/jwt' // jose, see authjs-jose skill
import { WsClientMessage, WsEvent } from '@ga10/shared/ws/events'

const wss = new WebSocketServer({ port: 4500 })

wss.on('connection', async (socket, req) => {
  // 1) Auth on connection (not per message)
  const token = new URL(req.url!, 'http://x').searchParams.get('token')
  const claims = await verifyJwt(token).catch(() => null)
  if (!claims) return socket.close(4401, 'Unauthorized')

  // 2) Heartbeat — kill zombies
  socket.isAlive = true
  socket.on('pong', () => (socket.isAlive = true))

  // 3) Per-connection state
  const subs = new Set<string>()

  socket.on('message', (raw) => {
    const parsed = WsClientMessage.safeParse(JSON.parse(raw.toString()))
    if (!parsed.success) return socket.send(JSON.stringify({ type: 'error', reason: 'bad_message' }))
    const msg = parsed.data
    if (msg.type === 'ping') socket.send(JSON.stringify({ type: 'pong', t: msg.t }))
    if (msg.type === 'subscribe') subs.add(msg.channel)
    if (msg.type === 'unsubscribe') subs.delete(msg.channel)
  })
})

setInterval(() => {
  wss.clients.forEach((c) => {
    if (!c.isAlive) return c.terminate()
    c.isAlive = false
    c.ping()
  })
}, 30_000)
```

## Client (apps/web)

```ts
// apps/web/src/lib/ws-client.ts
import { WsEvent } from '@ga10/shared/ws/events'

export function createWsClient(url: string, token: string) {
  let ws: WebSocket | null = null
  let attempt = 0
  let backoff = 500
  const listeners = new Set<(e: WsEvent) => void>()

  function connect() {
    ws = new WebSocket(`${url}?token=${encodeURIComponent(token)}`)
    ws.onopen = () => {
      attempt = 0
      backoff = 500
    }
    ws.onmessage = (ev) => {
      const parsed = WsEvent.safeParse(JSON.parse(ev.data))
      if (parsed.success) listeners.forEach((cb) => cb(parsed.data))
    }
    ws.onclose = () => {
      attempt++
      const delay = Math.min(backoff * 2 ** attempt, 30_000) + Math.random() * 250
      setTimeout(connect, delay)
    }
  }

  connect()
  return {
    send(msg: unknown) { ws?.send(JSON.stringify(msg)) },
    on(cb: (e: WsEvent) => void) { listeners.add(cb); return () => listeners.delete(cb) },
  }
}
```

## Backpressure

`ws` will buffer if the client is slow. If you're pushing from a hot path (e.g. a job streaming progress), check `socket.bufferedAmount`:

```ts
if (socket.bufferedAmount < 1_000_000) socket.send(payload)
```

For high-rate events, **coalesce** (send the latest value, not every tick).

## Anti-Patterns

1. **Auth per message** — auth on connection only (or first message with a `auth` frame, then upgrade).
2. **`ws.broadcast` from socket.io** — raw `ws` has no `broadcast`; iterate `wss.clients` and filter.
3. **Unbounded reconnect** — use exponential backoff with jitter, cap at 30s.
4. **Trusting the token in query string** for production-grade privacy — consider a short-lived ticket exchanged via `POST /api/ws-ticket`.
5. **Sending binary without `binaryType: 'arraybuffer'`** on the client — strings are cheaper for JSON.

## Reference

- https://github.com/websockets/ws
- Project: `apps/worker/src/ws/`, `apps/web/src/lib/ws-client.ts`, `packages/shared/src/ws/`
