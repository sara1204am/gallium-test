// AI cost budget enforcement (COST_BUDGETS.md §Caps, G01–G05 locked 2026-05-11).
// Checks ai_spend_monthly view against office.ai_monthly_limit_usd.
// Hard-blocks at 100 %; soft-warns at 80 % via logger only (email alert is Tier 3).
import type { RequestContext } from '../http/context';
import { readPrisma } from '../db/read-client';
import { TooManyRequestsError } from '../http/errors';

// Estimated cost in USD for this call using gpt-4o-mini rates (2026-05).
// Called before the LLM request to enforce the budget pre-emptively.
// Redis caches the current-month spend per office to avoid a DB query on every call.
const CACHE_TTL_SECS = 300; // 5 min — acceptable lag vs DB accuracy

function spendCacheKey(officeId: string): string {
  return `ai:spend:${officeId}:${new Date().toISOString().slice(0, 7)}`; // YYYY-MM
}

export async function checkAiBudget(ctx: RequestContext): Promise<void> {
  const officeId = ctx.user?.officeIds?.[0];
  if (!officeId) return; // no office → no cap to enforce

  // Cache lookup — avoids DB query on every request.
  const cacheKey = spendCacheKey(officeId);
  const cached = await ctx.redis.get(cacheKey);
  let spendUsd: number;

  if (cached !== null) {
    spendUsd = parseFloat(cached);
  } else {
    type SpendRow = { usd_estimate: string | null };
    const [row] = await readPrisma(ctx).$queryRaw<SpendRow[]>`
      SELECT usd_estimate::text
      FROM   ai_spend_monthly
      WHERE  office_id = ${officeId}
        AND  month     = date_trunc('month', now())
    `;
    spendUsd = row?.usd_estimate ? parseFloat(row.usd_estimate) : 0;
    // Fire-and-forget cache write with short TTL.
    void ctx.redis.set(cacheKey, spendUsd.toString(), 'EX', CACHE_TTL_SECS);
  }

  // Fetch the office limit (Prisma, not raw SQL — office is a first-class model).
  const office = await ctx.prisma.office.findUnique({
    where: { id: officeId },
    select: { aiMonthlyLimitUsd: true },
  });
  const limitUsd = office?.aiMonthlyLimitUsd ?? 50.0;

  const pct = spendUsd / limitUsd;

  if (pct >= 1.0) {
    ctx.logger.warn(
      { officeId, spendUsd, limitUsd },
      'ai-budget: monthly cap reached — blocking request',
    );
    throw new TooManyRequestsError('ai_budget_exceeded');
  }

  if (pct >= 0.8) {
    ctx.logger.warn(
      { officeId, spendUsd, limitUsd, pct: Math.round(pct * 100) },
      'ai-budget: 80% monthly cap reached',
    );
  }
}

