// Subscribes to Redis catalog:changed:* and forwards to connected WS clients as
// the 'catalog:changed' event, so they invalidate their persisted catalog cache.
// Called once at worker startup. Uses a dedicated Redis subscriber connection.
import { redis } from '../redis';
import { hub } from '../ws/hub';
import { logger } from '../logger';

/**
 * Map a `catalog:changed:<suffix>` Redis channel to a hub WS channel.
 * 'global' fans out to everyone ('broadcast'); any other suffix is an office id.
 */
export function resolveWsChannel(channel: string): string {
  const suffix = channel.replace('catalog:changed:', '');
  return suffix === 'global' ? 'broadcast' : `office:${suffix}`;
}

export function initCatalogBroadcast(): void {
  const sub = redis.duplicate();

  sub.psubscribe('catalog:changed:*', (err) => {
    if (err) logger.error({ err }, 'catalog-broadcast: psubscribe failed');
    else logger.info('catalog-broadcast: subscribed to catalog:changed:*');
  });

  sub.on('pmessage', (_pattern: string, channel: string, message: string) => {
    const wsChannel = resolveWsChannel(channel);
    let payload: unknown;
    try { payload = JSON.parse(message); } catch { payload = {}; }
    hub.emit(wsChannel, 'catalog:changed', payload);
  });

  sub.on('error', (err) => {
    logger.error({ err }, 'catalog-broadcast: Redis subscriber error');
  });
}
