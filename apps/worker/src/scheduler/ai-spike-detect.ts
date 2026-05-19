// Hourly AI cost spike detector (COST_BUDGETS.md §Tier 2).
// Alert threshold: current hour's per-office spend > 10× the 7-day p50 hourly baseline.
import { SimpleIntervalJob, Task } from 'toad-scheduler';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { logger } from '../logger';

const SPIKE_THRESHOLD = 10;

type SpendRow = { office_id: string; hour_usd: string; p50_usd: string };

const task = new Task('ai-spike-detect', async () => {
  try {
    // Current hour spend per office vs 7-day p50 of hourly spend.
    // We derive hourly USD from ai_prompt_log directly (avoids stale materialized view).
    const rows = await prisma.$queryRaw<SpendRow[]>(Prisma.sql`
      WITH current_hour AS (
        SELECT
          office_id,
          ROUND(
            (SUM(input_tokens) * 0.00015 / 1000.0) +
            (SUM(output_tokens) * 0.00060 / 1000.0),
            6
          ) AS hour_usd
        FROM ai_prompt_log
        WHERE
          office_id IS NOT NULL
          AND created_at >= date_trunc('hour', now())
          AND created_at <  date_trunc('hour', now()) + INTERVAL '1 hour'
        GROUP BY office_id
      ),
      history AS (
        SELECT
          office_id,
          date_trunc('hour', created_at) AS hour,
          ROUND(
            (SUM(input_tokens) * 0.00015 / 1000.0) +
            (SUM(output_tokens) * 0.00060 / 1000.0),
            6
          ) AS hour_usd
        FROM ai_prompt_log
        WHERE
          office_id IS NOT NULL
          AND created_at >= now() - INTERVAL '7 days'
          AND created_at <  date_trunc('hour', now())
        GROUP BY office_id, date_trunc('hour', created_at)
      ),
      baselines AS (
        SELECT
          office_id,
          PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY hour_usd) AS p50_usd
        FROM history
        GROUP BY office_id
      )
      SELECT c.office_id, c.hour_usd::text, COALESCE(b.p50_usd, 0)::text AS p50_usd
      FROM current_hour c
      LEFT JOIN baselines b USING (office_id)
    `);

    for (const row of rows) {
      const hourUsd = parseFloat(row.hour_usd);
      const p50Usd = parseFloat(row.p50_usd);
      if (p50Usd > 0 && hourUsd / p50Usd >= SPIKE_THRESHOLD) {
        logger.warn(
          {
            officeId: row.office_id,
            hourUsd,
            p50Usd,
            ratio: Math.round(hourUsd / p50Usd),
          },
          'ai-spike-detect: spend spike detected',
        );
      }
    }
  } catch (err) {
    logger.error({ err }, 'ai-spike-detect: query failed');
  }
});

export const aiSpikeDetectJob = new SimpleIntervalJob({ hours: 1, runImmediately: false }, task);
