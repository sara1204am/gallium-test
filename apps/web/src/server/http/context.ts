// RequestContext — explicit DI container handed to services/repositories.
// Built once per request (e.g. by `withAuth`); never global state beyond
// the singletons it bundles.
import type { PrismaClient } from '@prisma/client';
import type IORedis from 'ioredis';
import type { Logger } from 'pino';
import { randomUUID } from 'node:crypto';
import { prisma } from '../prisma';
import { prismaReplica } from '../prisma-replica';
import { redis } from '../redis';
import { logger } from '../logger';
import { env } from '../env';
import { QueryCache } from '../query-cache';
import { auditContext } from '../prisma-audit';
import { queryRequestContext } from '../prisma-slow-query';

export interface AuthedUser {
  id: string;
  email: string;
  roles: string[];
  officeIds: string[];
}

export interface RequestContext {
  requestId: string;
  ip: string;
  prisma: PrismaClient;
  prismaReplica: PrismaClient | null;
  redis: IORedis;
  qc: QueryCache;
  logger: Logger;
  user?: AuthedUser;
}

// Singleton — one QueryCache per process, shared across all requests.
const queryCache = new QueryCache(redis);

export interface BuildContextOptions {
  ip?: string;
  user?: AuthedUser;
}

export function buildContext(opts: BuildContextOptions = {}): RequestContext {
  const requestId = randomUUID();
  auditContext.enterWith({ userId: opts.user?.id ?? null });
  queryRequestContext.enterWith({ requestId });
  return {
    requestId,
    ip: opts.ip ?? 'unknown',
    prisma,
    prismaReplica,
    redis,
    qc: queryCache,
    logger: logger.child({ requestId }),
    user: opts.user,
  };
}

// `X-Forwarded-For` and `X-Real-IP` are client-controlled unless an upstream
// proxy overwrites them. We only honour them when `TRUST_PROXY=true` is set
// explicitly — without that, rotating XFF values would bypass every per-IP
// rate limit (login, signup, forgot-password, passkey recovery).
//
// When TRUST_PROXY is false we cannot recover the real connecting IP from a
// Next.js Request (the socket isn't exposed at the App Router boundary), so
// we collapse all traffic onto a single bucket. That's worse for legitimate
// users but eliminates the spoof. Production deployments behind NGINX must
// set TRUST_PROXY=true.
export function extractIp(req: Request): string {
  if (env.TRUST_PROXY) {
    const xff = req.headers.get('x-forwarded-for');
    if (xff) return xff.split(',')[0]?.trim() ?? 'unknown';
    const real = req.headers.get('x-real-ip');
    if (real) return real;
  }
  return 'direct';
}
