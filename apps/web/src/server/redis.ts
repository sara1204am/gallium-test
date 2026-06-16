import IORedis from 'ioredis';
import { env } from './env';
import { logger } from './logger';

const globalForRedis = globalThis as unknown as { redis?: IORedis };

function createRedis(): IORedis {
  const client = new IORedis(env.REDIS_URL, {
    maxRetriesPerRequest: null, // required by BullMQ
    enableReadyCheck: true,
    // Don't open a socket at import time. Without this, the module-scope client
    // connects eagerly, so loading any chunk that pulls in this module during
    // `next build` (static prerender / page-data collection) fires a connection
    // attempt to an unreachable Redis and crashes the build worker.
    lazyConnect: true,
  });
  // ioredis re-emits connection failures as an 'error' event. With no listener,
  // Node turns that into an uncaughtException — which is exactly what killed the
  // production build when Redis was unreachable. Swallow it (callers that issue
  // commands handle their own failures); log only outside production to avoid
  // noise during build/prerender.
  client.on('error', (err) => {
    if (env.NODE_ENV !== 'production') {
      logger.warn({ err: (err as Error)?.message ?? err }, '[redis] connection error');
    }
  });
  return client;
}

export const redis = globalForRedis.redis ?? createRedis();

if (env.NODE_ENV !== 'production') globalForRedis.redis = redis;

export const bullmqConnection = { connection: redis };
