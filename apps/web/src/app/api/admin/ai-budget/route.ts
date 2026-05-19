import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx, claims }) => {
  if (!(await enforce(claims.roles, 'ai_settings:*', 'read'))) {
    throw new ForbiddenError('ai_settings_read_denied');
  }

  const officeId = req.nextUrl.searchParams.get('officeId') ?? claims.officeIds[0] ?? null;

  type SpendRow = { usd_estimate: string | null; calls: string | null; input_tokens: string | null; output_tokens: string | null };
  const rows = officeId
    ? await ctx.prisma.$queryRaw<SpendRow[]>`
        SELECT usd_estimate::text, calls::text, input_tokens::text, output_tokens::text
        FROM   ai_spend_monthly
        WHERE  office_id = ${officeId}
          AND  month     = date_trunc('month', now())
      `
    : await ctx.prisma.$queryRaw<SpendRow[]>`
        SELECT
          SUM(usd_estimate)::text  AS usd_estimate,
          SUM(calls)::text         AS calls,
          SUM(input_tokens)::text  AS input_tokens,
          SUM(output_tokens)::text AS output_tokens
        FROM ai_spend_monthly
        WHERE month = date_trunc('month', now())
      `;

  const row = rows[0];
  const spendUsd = row?.usd_estimate ? parseFloat(row.usd_estimate) : 0;
  const calls = row?.calls ? parseInt(row.calls) : 0;
  const inputTokens = row?.input_tokens ? parseInt(row.input_tokens) : 0;
  const outputTokens = row?.output_tokens ? parseInt(row.output_tokens) : 0;

  let limitUsd = 50.0;
  if (officeId) {
    const office = await ctx.prisma.office.findUnique({
      where: { id: officeId },
      select: { aiMonthlyLimitUsd: true },
    });
    limitUsd = office?.aiMonthlyLimitUsd ?? 50.0;
  }

  const month = new Date().toISOString().slice(0, 7); // YYYY-MM

  return json({
    officeId,
    month,
    spendUsd,
    limitUsd,
    pctUsed: limitUsd > 0 ? Math.min(spendUsd / limitUsd, 1) : 0,
    calls,
    inputTokens,
    outputTokens,
  });
});
