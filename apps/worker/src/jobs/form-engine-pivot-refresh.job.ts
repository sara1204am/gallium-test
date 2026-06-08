import { Worker } from 'bullmq';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';

export interface FormEnginePivotRefreshJobData {
  formDefinitionId: string;
  formSlug: string;
}

const VIEW_NAME_REGEX = /^[a-z0-9_]{1,60}$/;

export const formEnginePivotRefreshWorker = new Worker<FormEnginePivotRefreshJobData>(
  'form-engine-pivot-refresh',
  async (job) => {
    const { formDefinitionId, formSlug } = job.data;

    await job.updateProgress(10);

    const pivotMeta = await prisma.form_pivot_meta.findUnique({
      where: { formDefinitionId },
    });

    if (!pivotMeta) {
      throw new Error(`Pivot meta not found for formDefinitionId: ${formDefinitionId}`);
    }

    await job.updateProgress(30);

    if (!VIEW_NAME_REGEX.test(pivotMeta.viewName)) {
      throw new Error(`Invalid view name: ${pivotMeta.viewName}`);
    }

    await prisma.form_pivot_meta.update({
      where: { id: pivotMeta.id },
      data: { refreshStatus: 'refreshing' },
    });

    await job.updateProgress(50);

    try {
      await prisma.$executeRawUnsafe(
        `REFRESH MATERIALIZED VIEW CONCURRENTLY "${pivotMeta.viewName}"`,
      );

      await prisma.form_pivot_meta.update({
        where: { id: pivotMeta.id },
        data: {
          refreshStatus: 'ok',
          lastRefreshedAt: new Date(),
          refreshError: null,
        },
      });

      await job.updateProgress(100);

      logger.info({ formSlug, viewName: pivotMeta.viewName }, 'pivot refresh done');
    } catch (err) {
      await prisma.form_pivot_meta.update({
        where: { id: pivotMeta.id },
        data: {
          refreshStatus: 'failed',
          refreshError: err instanceof Error ? err.message : String(err),
        },
      });
      throw err;
    }
  },
  { connection: redis, concurrency: 1 },
);

formEnginePivotRefreshWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'form-engine-pivot-refresh job failed');
});
