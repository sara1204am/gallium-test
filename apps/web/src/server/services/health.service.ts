// UX-004 — health probes for `/api/health`.
//
// Each probe swallows its own error and resolves to a literal up/down so the
// route can compose them without try/catch and never leak a stack trace. Used
// by the client connectivity probe (HEAD) and the /admin/health panel (GET).
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';

export type ProbeResult = 'up' | 'down';

/** Ping Postgres with a trivial query. */
export async function pingDb(): Promise<ProbeResult> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return 'up';
  } catch {
    return 'down';
  }
}

/** Ping Redis. */
export async function pingRedis(): Promise<ProbeResult> {
  try {
    const pong = await redis.ping();
    return pong === 'PONG' ? 'up' : 'down';
  } catch {
    return 'down';
  }
}
