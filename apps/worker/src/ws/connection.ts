// Per-connection lifecycle: authenticate → register → dispatch inbound → cleanup.
import type { IncomingMessage } from 'node:http';
import type { WebSocket } from 'ws';
import { logger } from '../logger';
import { parseCookies } from './parse-cookie';
import { verifyWsToken, type WsClaims } from './verify-token';
import { hub } from './hub';
import { handleAuthPing } from './channels/auth';
import { handleTranscribeStart } from './channels/transcribe';
import type { WsMessage } from '@ga10/shared/types/ws-events';

// Close codes that mirror legacy @fastify/websocket behaviour.
const CLOSE_AUTH_FAILED = 4401;
const CLOSE_PROTOCOL_ERROR = 4400;

function send(socket: WebSocket, event: string, payload: unknown): void {
  if (socket.readyState === 1 /* OPEN */) {
    socket.send(JSON.stringify({ event, payload } satisfies WsMessage));
  }
}

export async function handleUpgrade(socket: WebSocket, req: IncomingMessage): Promise<void> {
  // 1. Extract and verify JWT from cookie header.
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies['ga10_token'];

  if (!token) {
    logger.warn({ ip: req.socket.remoteAddress }, 'ws: no token cookie — closing');
    socket.close(CLOSE_AUTH_FAILED, 'unauthorized');
    return;
  }

  let claims: WsClaims;
  try {
    claims = await verifyWsToken(token);
  } catch (err) {
    logger.warn({ err, ip: req.socket.remoteAddress }, 'ws: token verification failed — closing');
    socket.close(CLOSE_AUTH_FAILED, 'unauthorized');
    return;
  }

  // 2. Register in hub channels: user-scoped + all office-scoped.
  const userChannel = `user:${claims.sub}`;
  const officeChannels = claims.officeIds.map((id) => `office:${id}`);
  hub.register(socket, [userChannel, ...officeChannels]);

  logger.info(
    { userId: claims.sub, officeIds: claims.officeIds, total: hub.totalConnections() },
    'ws: client registered',
  );

  // 3. Wire inbound message dispatch.
  socket.on('message', (raw) => {
    let msg: WsMessage;
    try {
      msg = JSON.parse(raw.toString()) as WsMessage;
    } catch {
      send(socket, 'error', { code: 'parse_error' });
      return;
    }

    const { event, payload } = msg;

    switch (event) {
      case 'auth:ping':
        handleAuthPing(socket);
        break;

      case 'subscribe:office': {
        const officeId = typeof payload === 'string' ? payload : (payload as { officeId?: string })?.officeId;
        if (typeof officeId === 'string' && officeId) {
          hub.subscribe(socket, `office:${officeId}`);
          logger.debug({ userId: claims.sub, officeId }, 'ws: subscribed to office');
        } else {
          send(socket, 'error', { code: 'invalid_office_id' });
        }
        break;
      }

      case 'unsubscribe:office': {
        const officeId = typeof payload === 'string' ? payload : (payload as { officeId?: string })?.officeId;
        if (typeof officeId === 'string' && officeId) {
          hub.unsubscribe(socket, `office:${officeId}`);
          logger.debug({ userId: claims.sub, officeId }, 'ws: unsubscribed from office');
        }
        break;
      }

      case 'transcribe:start':
        handleTranscribeStart(socket, claims.sub, payload as { jobId?: string; lang?: string });
        break;

      default:
        logger.debug({ event, userId: claims.sub }, 'ws: unknown event — ignoring');
        send(socket, 'error', { code: 'unknown_event', event });
    }
  });

  // 4. Cleanup on disconnect.
  socket.on('close', (code, reason) => {
    hub.unregister(socket);
    logger.info(
      { userId: claims.sub, code, reason: reason.toString(), total: hub.totalConnections() },
      'ws: client disconnected',
    );
  });

  socket.on('error', (err) => {
    logger.warn({ err, userId: claims.sub }, 'ws: socket error');
  });

  // 5. Send a welcome handshake so the client knows the auth succeeded.
  send(socket, 'auth:pong', { ts: Date.now() });
}

export async function rejectUpgrade(socket: WebSocket, req: IncomingMessage, reason: string): Promise<void> {
  logger.warn({ ip: req.socket.remoteAddress, reason }, 'ws: rejecting upgrade');
  socket.close(CLOSE_PROTOCOL_ERROR, reason);
}
