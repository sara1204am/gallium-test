// Backfill the semantic search index (search_index) for all indexable entities.
//
// Usage:  pnpm -F @ga10/web search:backfill
// Requires AI_KEY (and optionally AI_BASE_URL / AI_EMBEDDING_MODEL) for embeddings.
// Idempotent: re-running re-embeds and upserts (ON CONFLICT). Safe to run anytime.

import { PrismaClient } from '@prisma/client';
import { backfillSearchIndex } from '../src/server/lib/search/indexer';

async function main() {
  const prisma = new PrismaClient();
  const startedAt = Date.now();
  console.log('Backfilling search_index…');
  try {
    const results = await backfillSearchIndex(prisma, (msg) => process.stdout.write(`  ${msg}\r`));
    process.stdout.write('\n');
    let total = 0;
    for (const r of results) {
      console.log(`  ${r.type.padEnd(16)} indexed ${r.indexed}`);
      total += r.indexed;
    }
    console.log(`Done: ${total} entries in ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
  } catch (e) {
    console.error('\nBackfill failed:', e instanceof Error ? e.message : e);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void main();
