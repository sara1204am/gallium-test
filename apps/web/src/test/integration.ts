// Shared harness for repository INTEGRATION tests that drive real Prisma against
// a dedicated test Postgres (`DATABASE_URL_TEST`). Per .claude/rules/testing.md,
// these are NOT part of the fast unit run (which has no DB) — they live in
// `*.integration.test.ts` files and run via `vitest.integration.config.ts`.
//
// Repository functions take a `tx` (PrismaClient | Prisma.TransactionClient) as
// their first arg, so each test seeds + queries inside a transaction that is
// ALWAYS rolled back — nothing persists, tests stay isolated, no manual teardown.
import { PrismaClient, Prisma } from '@prisma/client';
import { describe } from 'vitest';

const url = process.env.DATABASE_URL_TEST;

/** True when a test Postgres is configured (provision it with `pnpm db:test:setup`). */
export const HAS_TEST_DB = Boolean(url);

/** Skip a suite when no test DB is configured, so `pnpm test` stays green without one. */
export const describeIntegration = describe.skipIf(!HAS_TEST_DB);

/** Client pointed at the test DB. Null-typed when absent (suites are skipped). */
export const testPrisma: PrismaClient = HAS_TEST_DB
  ? new PrismaClient({ datasources: { db: { url } } })
  : (null as unknown as PrismaClient);

const ROLLBACK = Symbol('integration-rollback');

/**
 * Run `fn` inside an interactive transaction that is always rolled back. Seed
 * fixtures and call repository functions with the provided `tx`; on return the
 * transaction unwinds, leaving the test DB untouched.
 */
export async function withRollback(
  fn: (tx: Prisma.TransactionClient) => Promise<void>,
): Promise<void> {
  try {
    await testPrisma.$transaction(
      async (tx) => {
        await fn(tx);
        throw ROLLBACK;
      },
      { timeout: 20_000, maxWait: 20_000 },
    );
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  }
}
