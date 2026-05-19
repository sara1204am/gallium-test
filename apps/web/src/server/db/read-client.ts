// Read-client helper — returns the read replica when `DATABASE_URL_REPLICA`
// is configured, otherwise falls back to the primary. Heavy-read paths
// (stats aggregations, semantic search, AI spend roll-up, library RAG)
// import this and pass the result to Prisma so writes always go primary
// but reads can be offloaded.
//
// Usage:
//   const read = readPrisma(ctx);
//   const rows = await read.$queryRaw`SELECT …`;
//
// NEVER route writes through this helper. If you call `$executeRaw` against
// a replica, Postgres rejects it (read-only) and you'll get a useful error
// — but the right thing is to never type `readPrisma(ctx).$execute…` in
// the first place.
import type { PrismaClient } from '@prisma/client';
import type { RequestContext } from '../http/context';

export function readPrisma(ctx: RequestContext): PrismaClient {
  return ctx.prismaReplica ?? ctx.prisma;
}
