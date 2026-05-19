import { z } from 'zod';
import Handlebars from 'handlebars';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { NotFoundError, ValidationError } from '@/server/http/errors';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { prisma } from '@/server/prisma';
import { runQuery } from '@/server/reports/runner';
import { reportPdfQueue } from '@/server/queues/report-pdf.queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  params: z.record(z.unknown()).default({}),
  includeCharts: z.boolean().default(false),
});

// Simple bar-chart SVG helper available to Handlebars templates
Handlebars.registerHelper('barChart', (data: unknown, options: Handlebars.HelperOptions) => {
  const rows = Array.isArray(data) ? data : [];
  const labelKey = (options.hash?.['label'] as string) ?? 'label';
  const valueKey = (options.hash?.['value'] as string) ?? 'value';
  const values = rows.map((r) => Number((r as Record<string, unknown>)[valueKey] ?? 0));
  const max = Math.max(...values, 1);
  const w = 400;
  const barH = 20;
  const gap = 6;
  const h = rows.length * (barH + gap) + 20;
  const bars = rows
    .map((r, i) => {
      const label = String((r as Record<string, unknown>)[labelKey] ?? '');
      const val = values[i] ?? 0;
      const bw = Math.round((val / max) * (w - 120));
      const y = i * (barH + gap) + 10;
      return `<rect x="110" y="${y}" width="${bw}" height="${barH}" fill="#6366f1"/><text x="105" y="${y + barH - 4}" text-anchor="end" font-size="11" fill="#374151">${label}</text><text x="${110 + bw + 4}" y="${y + barH - 4}" font-size="11" fill="#374151">${val}</text>`;
    })
    .join('');
  return new Handlebars.SafeString(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${bars}</svg>`,
  );
});

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await consumeRateLimit(ctx.redis, { name: 'report-pdf', points: 5, duration: 60 }, claims.sub);

  const rawBody = await req.json().catch(() => ({}));
  const { params: rawParams, includeCharts } = bodySchema.parse(rawBody);

  const sp = new URL(req.url).searchParams;
  const templateId = sp.get('templateId');
  if (!templateId) throw new ValidationError('template_id_required');

  const template = await prisma.report_template.findUnique({
    where: { id: templateId, active: true },
    include: { subreports: { include: { child: true }, orderBy: { sortOrder: 'asc' } } },
  });
  if (!template) throw new NotFoundError('report_not_found');

  // Run main query
  const data = await runQuery(ctx.prisma, template.queryKey, rawParams as Record<string, unknown>);
  const ctx2 = data as Record<string, unknown>;

  // Resolve sub-reports and inject into template context
  for (const sub of template.subreports) {
    const subData = await runQuery(ctx.prisma, sub.child.queryKey, rawParams as Record<string, unknown>);
    ctx2[sub.placeholderKey] = subData;
  }

  if (includeCharts) ctx2['_charts'] = true;

  const hbs = Handlebars.compile(template.template);
  const html = hbs(ctx2);

  const execution = await prisma.report_execution.create({
    data: {
      templateId,
      userId: claims.sub,
      // AI: any allowed because Prisma Json accepts any serializable value
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      params: rawParams as any,
      format: 'pdf',
      pdfStatus: 'QUEUED',
      createdAt: new Date(),
    },
  });

  const job = await reportPdfQueue.add('render-pdf', {
    executionId: execution.id,
    userId: claims.sub,
    html,
  });

  return json({ jobId: job.id, executionId: execution.id }, 202);
});
