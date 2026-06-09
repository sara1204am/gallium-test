// POST /api/dashboards/widget-data — resolve the data for a single dashboard
// widget. Body validated by `widgetDataRequestSchema`; the resolver applies its
// own office scope from the request context. Returns `{ data }` shaped as one of
// KpiData / ListData / ChartData / FeedData per the widget `source`.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { widgetDataRequestSchema } from '@ga10/shared';
import { resolveWidgetData } from '@/server/services/widget-data.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const body = widgetDataRequestSchema.parse(raw);

  const data = await resolveWidgetData(ctx, body.source, body.config);
  return json({ data });
});
