// Auth channel — keepalive ping/pong only.
// Server-side forced logout is pushed via hub.emit(`user:<id>`, 'auth:logout', ...)
// by any code that needs to invalidate a session (e.g. admin revoke, password change).
import type { WebSocket } from 'ws';

export function handleAuthPing(socket: WebSocket): void {
  const msg = JSON.stringify({ event: 'auth:pong', payload: { ts: Date.now() } });
  if (socket.readyState === 1 /* OPEN */) socket.send(msg);
}
