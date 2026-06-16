import { SimpleIntervalJob, Task } from 'toad-scheduler';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { getReportSettings } from '../reports/settings';
import { deleteFile } from '../storage';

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

// Reports-module retention: prune GeneratedReport rows (and their stored files)
// older than `retentionDays` from the reports settings. 0 = keep forever (skip).
// Deleting a GeneratedReport cascades its ReportSignature; SignatureAuditLog rows
// are intentionally retained for compliance. Batched to bound each run's work.
const REPORT_RETENTION_BATCH = 500;

async function runReportRetention(): Promise<void> {
  let retentionDays = 0;
  try {
    ({ retentionDays } = await getReportSettings());
  } catch (err) {
    logger.warn({ err }, 'retention: could not load report settings — skipping report prune');
    return;
  }
  if (retentionDays <= 0) return;

  const threshold = new Date(Date.now() - retentionDays * 86_400_000);
  const stale = await prisma.generatedReport.findMany({
    where: { createdAt: { lt: threshold } },
    select: { id: true, filePath: true },
    take: REPORT_RETENTION_BATCH,
  });
  if (stale.length === 0) return;

  for (const r of stale) {
    if (r.filePath) {
      try {
        await deleteFile(r.filePath);
      } catch (err) {
        // Best-effort: a missing/unreachable object must not block the DB prune.
        logger.warn({ err, id: r.id }, 'retention: report file delete failed');
      }
    }
  }

  const { count } = await prisma.generatedReport.deleteMany({
    where: { id: { in: stale.map((r) => r.id) } },
  });
  logger.info({ count, retentionDays }, 'retention: pruned generated reports');
}

export const retentionJob = new SimpleIntervalJob(
  { hours: 24, runImmediately: false },
  new Task('retention', async () => {
    await runRetention();
    await runReportRetention();
  }),
);
