/**
 * POST /api/translations/ai-reports/run/[checkType] — re-run a check.
 *   placeholders | lengths | glossary | tone:<lang> | all
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { AIReportsService } from '@/server/services/translations/ai-reports.service';
import { RunAiReportParams } from '@/server/http/schemas/translations';
import { checkAiConfigured } from '../../../ai/_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ checkType: string }>(
  async ({ ctx, params }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;
    const parsed = RunAiReportParams.safeParse(params);
    if (!parsed.success) return error(400, 'invalid_check_type');
    const out = await new AIReportsService(ctx).rerun(parsed.data.checkType);
    return json(out);
  },
  { roles: ['admin', 'developer'] },
);
