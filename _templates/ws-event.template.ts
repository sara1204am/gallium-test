// Template: WebSocket event (typed, server → client)
// WS implementation uses the raw `ws` library in apps/worker (NOT socket.io).
// Wire format: { "event": "<name>", "payload": <json> } — matches legacy @fastify/websocket
// for coexistence. See OPEN_DECISIONS.md §1.5.

// 1) Add the type in packages/shared/src/types/ws-events.ts:
//
// export interface ServerToClientEvents {
//   '{{event-name}}': (payload: {{Name}}Payload) => void;
// }
// export interface {{Name}}Payload { /* ... */ }

// 2) If this is a client → server event, add a Zod schema in
//    packages/shared/src/schemas/ws-events.ts:
//
// export const {{name}}PayloadSchema = z.object({ /* ... */ });

// 3) Server emit (worker job, service, or route handler that delegates to worker):
import { hub } from '../ws/hub';
import type { {{Name}}Payload } from '@ga10/shared/types/ws-events';

export function emit{{Name}}(userId: string, payload: {{Name}}Payload): void {
  hub.emit(`user:${userId}`, '{{event-name}}', payload);
}

// 4) In apps/web/src/hooks/useWS.ts, inside the message handler switch, add:
//
// case '{{event-name}}': {
//   const payload = msg.payload as {{Name}}Payload;
//   // update store / trigger toast / invalidate query
//   break;
// }
