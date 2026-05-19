/**
 * Smoke test: verifies the embed-beneficiary BullMQ job populates search_index.
 *
 * Requirements:
 *   - Postgres running (DATABASE_URL)
 *   - Redis running (REDIS_URL) with worker consuming the queue
 *   - OPENAI_API_KEY set in the worker environment
 *
 * Run:
 *   pnpm tsx apps/web/scripts/smoke-search-index.ts
 *   # or with env file:
 *   node --env-file=apps/worker/.env pnpm tsx apps/web/scripts/smoke-search-index.ts
 */

import { PrismaClient } from '@prisma/client';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';

const DB_URL = process.env.DATABASE_URL ?? 'postgresql://ga10:ga10dev@localhost:5433/ga10?schema=public';
const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';
const TIMEOUT_MS = 30_000;

const prisma = new PrismaClient({ datasources: { db: { url: DB_URL } } });
const redis = new IORedis(REDIS_URL, { maxRetriesPerRequest: null });

async function main() {
  console.log('▶ smoke-search-index: connecting…');

  // 1. Insert a test beneficiary.
  const ben = await prisma.beneficiary.create({
    data: {
      firstName: 'Smoke',
      lastName: 'Test',
      email: `smoke-${Date.now()}@test.local`,
      status: 'active',
      version: 0,
    },
  });
  console.log(`✓ Created beneficiary ${ben.id}`);

  // 2. Enqueue embed job (mimics what beneficiary.service.ts does on create/update).
  const queue = new Queue('embed-beneficiary', { connection: redis });
  const job = await queue.add('embed', { beneficiaryId: ben.id });
  console.log(`✓ Enqueued embed job ${job.id}`);

  // 3. Poll search_index for up to TIMEOUT_MS.
  console.log(`⏳ Waiting up to ${TIMEOUT_MS / 1000}s for worker to process…`);
  const deadline = Date.now() + TIMEOUT_MS;
  let row: { entity_id: string; has_embedding: boolean } | null = null;

  while (Date.now() < deadline) {
    const [result] = await prisma.$queryRaw<Array<{ entity_id: string; has_embedding: boolean }>>`
      SELECT entity_id, (embedding IS NOT NULL) AS has_embedding
      FROM search_index
      WHERE entity_type = 'beneficiary' AND entity_id = ${ben.id}
      LIMIT 1
    `;
    if (result) { row = result; break; }
    await new Promise((r) => setTimeout(r, 1000));
  }

  // 4. Clean up test data.
  await prisma.$executeRaw`DELETE FROM search_index WHERE entity_id = ${ben.id}`;
  await prisma.beneficiary.delete({ where: { id: ben.id } });
  console.log('✓ Cleaned up test data');

  await queue.close();
  await redis.quit();
  await prisma.$disconnect();

  if (!row) {
    console.error('✗ FAIL — search_index row not found within timeout.');
    console.error('  Check: (1) worker is running, (2) OPENAI_API_KEY is set in worker env.');
    process.exit(1);
  }

  if (!row.has_embedding) {
    console.error('✗ FAIL — row found but embedding column is null (embed job failed).');
    process.exit(1);
  }

  console.log('✓ PASS — search_index populated with non-null embedding.');
}

main().catch((e) => {
  console.error('✗ Unexpected error:', e);
  process.exit(1);
});
