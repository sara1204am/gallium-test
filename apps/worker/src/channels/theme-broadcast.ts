// Subscribes to Redis theme:updated:* and broadcasts to connected WS clients.
// Called once at worker startup. Uses a dedicated Redis subscriber connection.
import { redis } from '../redis';
import { hub } from '../ws/hub';
import { logger } from '../logger';

export function initThemeBroadcast(): void {
  const sub = redis.duplicate();

  sub.psubscribe('theme:updated:*', (err) => {
    if (err) logger.error({ err }, 'theme-broadcast: psubscribe failed');
    else logger.info('theme-broadcast: subscribed to theme:updated:*');
  });

  sub.on('pmessage', (_pattern: string, channel: string, message: string) => {
    // channel = 'theme:updated:{officeId}' | 'theme:updated:global'
    const suffix = channel.replace('theme:updated:', '');
    const wsChannel = suffix === 'global' ? 'broadcast' : `office:${suffix}`;
    let payload: unknown;
    try { payload = JSON.parse(message); } catch { payload = {}; }
    hub.emit(wsChannel, 'theme:updated', payload);
  });

  sub.on('error', (err) => {
    logger.error({ err }, 'theme-broadcast: Redis subscriber error');
  });
}
