import { SimpleIntervalJob, Task } from 'toad-scheduler';
import { prisma } from '../prisma';
import { logger } from '../logger';

// Supported model → Prisma table mapping for dynamic deleteMany
const MODEL_DELETE_MAP: Record<string, (threshold: Date) => Promise<{ count: number }>> = {
  comms_log: (t) => prisma.comms_log.deleteMany({ where: { createdAt: { lt: t } } }),
  audit_access_log: (t) => prisma.audit_access_log.deleteMany({ where: { createdAt: { lt: t } } }),
  entity_audit_log: (t) => prisma.entity_audit_log.deleteMany({ where: { createdAt: { lt: t } } }),
  ai_prompt_log: (t) => prisma.ai_prompt_log.deleteMany({ where: { createdAt: { lt: t } } }),
  dms_log: (t) => prisma.dms_log.deleteMany({ where: { createdAt: { lt: t } } }),
  retention_audit_log: (t) => prisma.retention_audit_log.deleteMany({ where: { ranAt: { lt: t } } }),
  form_export_job: (t) => prisma.form_export_job.deleteMany({ where: { requestedAt: { lt: t } } }),
  // MIN-3: user_login_log retained 90 days by default (seeded via migration).
  user_login_log: (t) => prisma.user_login_log.deleteMany({ where: { createdAt: { lt: t } } }),
};

async function runRetention(): Promise<void> {
  const now = new Date();

  // Load enabled policies from DB
  let policies: Array<{ id: string; model: string; days: number; label: string }> = [];
  try {
    policies = await prisma.retention_policy.findMany({ where: { enabled: true } });
  } catch (err) {
    // Table may not exist yet (first deploy before migration)
    logger.warn({ err }, 'retention: could not load policies from DB — skipping DB-driven run');
  }

  for (const policy of policies) {
    const deleteFn = MODEL_DELETE_MAP[policy.model];
    if (!deleteFn) {
      logger.warn({ model: policy.model }, 'retention: unsupported model in policy — skipped');
      continue;
    }
    const threshold = new Date(now.getTime() - policy.days * 86_400_000);
    try {
      const { count } = await deleteFn(threshold);
      await prisma.retention_audit_log.create({
        data: {
          policyId: policy.id,
          deletedCount: count,
          thresholdAt: threshold,
        },
      });
      if (count > 0) {
        logger.info({ count, model: policy.model, days: policy.days }, `retention: pruned ${policy.label}`);
      }
    } catch (err) {
      logger.error({ err, policyId: policy.id }, 'retention: purge failed');
    }
  }
}

export const retentionJob = new SimpleIntervalJob(
  { hours: 24, runImmediately: false },
  new Task('retention', () => void runRetention()),
);
