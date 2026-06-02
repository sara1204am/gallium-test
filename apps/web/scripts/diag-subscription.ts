/* Read-only diagnostic: why didn't a subscription fire/send?
   Run: pnpm --filter @ga10/web exec dotenv -e ../../.env -- tsx scripts/diag-subscription.ts */
import { PrismaClient } from '@prisma/client';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';

const prisma = new PrismaClient();

async function main() {
  const now = new Date();
  console.log('NOW (UTC):', now.toISOString());
  console.log('NOW (server local):', now.toString());

  const subs = await prisma.reportSubscription.findMany({ orderBy: { createdAt: 'desc' }, take: 20 });
  console.log(`\n=== ${subs.length} subscription(s) ===`);
  for (const s of subs) {
    console.log(`\n--- ${s.name} [${s.id}]`);
    console.log('  cron:', JSON.stringify(s.cronExpr), '| tz:', s.timezone, '| status:', s.status);
    console.log('  createdAt:', s.createdAt, '| lastRunAt:', s.lastRunAt, '| nextRunAt:', s.nextRunAt);
    console.log('  delivery:', JSON.stringify(s.delivery));
    const execs = await prisma.subscriptionExecution.findMany({
      where: { subscriptionId: s.id }, orderBy: { executedAt: 'desc' }, take: 5,
    });
    console.log(`  executions: ${execs.length}`);
    for (const e of execs) {
      console.log('    -', JSON.stringify({ status: e.status, executedAt: e.executedAt, error: e.errorMessage ?? null }));
    }
  }

  const redisUrl = process.env.REDIS_URL;
  if (redisUrl) {
    const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });
    const q = new Queue('report-subscription', { connection });
    const reps = await q.getRepeatableJobs();
    console.log(`\n=== ${reps.length} repeatable job(s) on 'report-subscription' ===`);
    for (const r of reps) {
      console.log('  ', JSON.stringify({ id: r.id, pattern: r.pattern, tz: r.tz, next: r.next ? new Date(r.next).toISOString() : null }));
    }
    const counts = await q.getJobCounts();
    console.log('  queue counts:', JSON.stringify(counts));
    await q.close();
    await connection.quit();
  } else {
    console.log('\n(no REDIS_URL — cannot inspect repeatable jobs)');
  }

  await prisma.$disconnect();
}

main().catch((e) => { console.error('DIAG ERROR:', e); process.exit(1); });
