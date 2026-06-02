/* End-to-end broadcast verification: creates a 1-recipient broadcast for a real
   beneficiary (Sofia), resolves REAL data via the internal endpoint (mirrors
   startBroadcast), enqueues the report-broadcast job, and prints what to check.
   Run: pnpm --filter @ga10/web exec dotenv -e ../../.env -- tsx scripts/verify-broadcast.ts <toEmail> */
import { PrismaClient } from '@prisma/client';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';

const TEMPLATE = '7aed2e42-e560-4e98-a914-d2be459d8a2b';
const ADMIN = 'seed-user-admin-0000000000000000';
const SOFIA = 'c7a84ff1-2b0e-473d-9860-2ffad6644f1c';
const DS_ID = 'ds-ficha-01';

async function main() {
  const toEmail = process.argv[2] ?? 'sara.acha21@gmail.com';
  const prisma = new PrismaClient();

  const bc = await prisma.broadcasting.create({
    data: {
      name: 'Verify broadcast (Sofia)', templateId: TEMPLATE, requestedBy: ADMIN,
      sharedParams: {}, delivery: { channel: 'email', subject: 'Tu ficha (broadcast test)' },
      status: 'running', totalCount: 1, startedAt: new Date(),
    },
  });
  const rec = await prisma.broadcastRecipient.create({
    data: {
      broadcastingId: bc.id, externalId: SOFIA, name: 'Sofia Garcia', email: toEmail,
      extraParams: { id: SOFIA }, status: 'pending',
    },
  });

  // Resolve REAL data through the same internal endpoint startBroadcast uses.
  const base = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3650';
  const r = await fetch(`${base}/api/reports/internal/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-internal-secret': process.env.INTERNAL_API_SECRET ?? '' },
    body: JSON.stringify({ templateId: TEMPLATE, userId: ADMIN, params: { [DS_ID]: { id: SOFIA } } }),
  });
  if (!r.ok) { console.error('internal resolve failed', r.status, await r.text()); process.exit(1); }
  const { resolvedData } = (await r.json()) as { resolvedData: Record<string, { firstName?: string }[]> };
  console.log('resolved firstName:', resolvedData?.[DS_ID]?.[0]?.firstName, '(should be "Sofia")');

  const connection = new IORedis(process.env.REDIS_URL ?? 'redis://localhost:6380', { maxRetriesPerRequest: null });
  const q = new Queue('report-broadcast', { connection });
  const job = await q.add('generate-for-recipient', {
    broadcastId: bc.id, recipientId: rec.id, templateId: TEMPLATE, resolvedData,
    delivery: { channel: 'email', email: toEmail, subject: 'Tu ficha (broadcast test)' },
  });
  console.log('enqueued broadcast job', job.id);
  console.log('broadcastId:', bc.id, '| recipientId:', rec.id, '| email →', toEmail);
  await q.close(); await connection.quit(); await prisma.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
