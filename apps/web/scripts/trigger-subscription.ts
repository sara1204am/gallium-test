/* Manually enqueue a one-off run of a subscription (re-fire the pending one).
   Run: pnpm --filter @ga10/web exec dotenv -e ../../.env -- tsx scripts/trigger-subscription.ts <subscriptionId> */
import { Queue } from 'bullmq';
import IORedis from 'ioredis';

async function main() {
  const id = process.argv[2] ?? '9190202b-335b-4f6a-bfae-c7e982e27724';
  const connection = new IORedis(process.env.REDIS_URL ?? 'redis://localhost:6380', { maxRetriesPerRequest: null });
  const q = new Queue('report-subscription', { connection });
  const job = await q.add('manual-trigger', { subscriptionId: id });
  console.log('enqueued job', job.id, 'for subscription', id);
  await q.close();
  await connection.quit();
}

main().catch((e) => { console.error(e); process.exit(1); });
