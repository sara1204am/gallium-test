// WebSocket hub — manages per-connection channel subscriptions and targeted delivery.
// Channels are plain strings: "user:<id>", "office:<id>", "broadcast".
// Wire format: { event: string, payload: unknown } JSON — matches legacy @fastify/websocket.
import type { WebSocket } from 'ws';
import { logger } from '../logger';
import type { WsMessage } from '@ga10/shared/types/ws-events';

class Hub {
  // channel → set of sockets subscribed to it
  private readonly channels = new Map<string, Set<WebSocket>>();
  // socket → set of channels it is in (for fast cleanup on close)
  private readonly socketChannels = new Map<WebSocket, Set<string>>();

  register(socket: WebSocket, channels: string[]): void {
    const socketSet = new Set<string>();
    this.socketChannels.set(socket, socketSet);
    for (const ch of channels) {
      socketSet.add(ch);
      if (!this.channels.has(ch)) this.channels.set(ch, new Set());
      this.channels.get(ch)!.add(socket);
    }
  }

  subscribe(socket: WebSocket, channel: string): void {
    const socketSet = this.socketChannels.get(socket);
    if (!socketSet) return;
    socketSet.add(channel);
    if (!this.channels.has(channel)) this.channels.set(channel, new Set());
    this.channels.get(channel)!.add(socket);
  }

  unsubscribe(socket: WebSocket, channel: string): void {
    this.socketChannels.get(socket)?.delete(channel);
    this.channels.get(channel)?.delete(socket);
    if (this.channels.get(channel)?.size === 0) this.channels.delete(channel);
  }

  unregister(socket: WebSocket): void {
    const channels = this.socketChannels.get(socket);
    if (channels) {
      for (const ch of channels) {
        this.channels.get(ch)?.delete(socket);
        if (this.channels.get(ch)?.size === 0) this.channels.delete(ch);
      }
    }
    this.socketChannels.delete(socket);
  }

  emit(channel: string, event: string, payload: unknown): void {
    const sockets = this.channels.get(channel);
    if (!sockets || sockets.size === 0) return;
    const msg = JSON.stringify({ event, payload } satisfies WsMessage);
    for (const socket of sockets) {
      if (socket.readyState === 1 /* OPEN */) {
        socket.send(msg, (err) => {
          if (err) logger.warn({ err, channel, event }, 'hub: send error');
        });
      }
    }
  }

  broadcast(event: string, payload: unknown): void {
    const msg = JSON.stringify({ event, payload } satisfies WsMessage);
    for (const [, sockets] of this.channels) {
      for (const socket of sockets) {
        if (socket.readyState === 1 /* OPEN */) {
          socket.send(msg, (err) => {
            if (err) logger.warn({ err, event }, 'hub: broadcast send error');
          });
        }
      }
    }
  }

  channelSize(channel: string): number {
    return this.channels.get(channel)?.size ?? 0;
  }

  totalConnections(): number {
    return this.socketChannels.size;
  }
}

// Singleton exported to job workers so they can push events.
export const hub = new Hub();
