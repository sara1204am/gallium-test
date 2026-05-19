---
description: Add a typed WebSocket event (server emit + client consume) using raw `ws`.
---

# Add WebSocket Event

> WS uses the raw `ws` library in `apps/worker` (NOT socket.io).
> Wire format: `{ "event": "<name>", "payload": <json> }`.

## Inputs
- Event name (kebab-case or namespaced colon-separated, e.g. `notification:new`).
- Payload shape.
- Direction: server → client (most common) or client → server.
- Target room: `user:<id>`, `office:<id>`, or `broadcast`.

## Steps

1. **Type** in `packages/shared/src/types/ws-events.ts`:
   ```typescript
   export interface ServerToClientEvents {
     'notification:new': (payload: NotificationPayload) => void;
   }
   export interface NotificationPayload { /* ... */ }
   ```

2. **Zod schema** — required only for client→server events — in
   `packages/shared/src/schemas/ws-events.ts`:
   ```typescript
   export const notificationCreatePayloadSchema = z.object({ /* ... */ });
   ```

3. **Worker emit** in `apps/worker/src/jobs/...` (or any server module that
   imports the hub):
   ```typescript
   import { hub } from '../ws/hub';
   hub.emit(`user:${userId}`, 'notification:new', payload);
   ```
   `hub.emit` serializes via `JSON.stringify({ event, payload })` and writes
   to every open socket subscribed to the room.

4. **Client hook** in `apps/web/src/hooks/useWS.ts`. The hook parses the
   incoming frame and routes by `msg.event`. Add a case:
   ```typescript
   case 'notification:new': {
     const payload = msg.payload as NotificationPayload;
     store.add(payload);
     break;
   }
   ```

5. **Auth check** for client→server: parse with the Zod schema, then run
   Casbin enforce on the action. Reject with
   `{ event: 'error', payload: { code, message } }` and close the socket
   if invalid.

6. **Test** in `apps/worker/src/ws/__tests__/`: spin up the WS server in
   test mode, open a `ws` client, subscribe to a room, emit, assert
   received frame.

## Rules
- `worker.md`
- `auth-acl.md`
- `security.md`

## Validation
- Event types compile-checked via `ServerToClientEvents` / `ClientToServerEvents`.
- Rate limit per connection: 10 msg/sec.
- Max payload: 10 MB.
- No event leak across rooms — assert in tests with two connected clients in different rooms.

## Reference
- Hub abstraction lives at `apps/worker/src/ws/hub.ts`.
