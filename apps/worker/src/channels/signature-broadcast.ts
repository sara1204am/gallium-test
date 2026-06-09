// Subscribes to Redis report:signature:* and forwards to connected WS clients.
// Called once at worker startup. Uses a dedicated Redis subscriber connection.
// Mirrors theme-broadcast.ts — bridges web-side report signature events to users.
import { redis } from '../redis';
import { hub } from '../ws/hub';
import { logger } from '../logger';

export function initSignatureBroadcast(): void {
  const sub = redis.duplicate();

  sub.psubscribe('report:signature:*', (err) => {
    if (err) logger.error({ err }, 'signature-broadcast: psubscribe failed');
    else logger.info('signature-broadcast: subscribed to report:signature:*');
  });

  sub.on('pmessage', (_pattern: string, channel: string, message: string) => {
    // channel = 'report:signature:{userId}'
    const userId = channel.replace('report:signature:', '');
    let payload: unknown;
    try { payload = JSON.parse(message); } catch { payload = {}; }
    hub.emit(`user:${userId}`, 'report:signature', payload);
  });

  sub.on('error', (err) => {
    logger.error({ err }, 'signature-broadcast: Redis subscriber error');
  });
}
