import { reportSubscriptionQueue } from '@/server/queues/report-subscription.queue';
import { prisma } from '@/server/prisma';

export async function scheduleSubscription(sub: {
  id: string;
  cronExpr: string;
  timezone: string;
}): Promise<void> {
  await reportSubscriptionQueue.add(
    `sub:${sub.id}`,
    { subscriptionId: sub.id },
    {
      repeat: { pattern: sub.cronExpr, tz: sub.timezone },
      jobId: `sub:${sub.id}`,
    },
  );
}

export async function unscheduleSubscription(subId: string): Promise<void> {
  const repeatableJobs = await reportSubscriptionQueue.getRepeatableJobs();
  const job = repeatableJobs.find((j) => j.id === `sub:${subId}`);
  if (job) {
    await reportSubscriptionQueue.removeRepeatableByKey(job.key);
  }
}

export async function initScheduler(): Promise<void> {
  const subs = await prisma.reportSubscription.findMany({
    where: { status: 'ACTIVE' },
  });
  for (const sub of subs) {
    await scheduleSubscription(sub);
  }
}
