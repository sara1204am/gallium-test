// Report Designer — PDF worker job for canvas-based report definitions (RD-3).
//
// Queue name:  report-render-definition
// Producer:    apps/web/src/server/queues/report-render-definition.queue.ts
// Trigger:     POST /api/reports/definitions/[id]/pdf  (kind:'definition' branch)
//
// Pipeline:
//   1. Fetch data-source rows via runner.ts (worker copy).
//   2. Resolve canvas variables + expressions (evaluateExpression from @ga10/shared).
//   3. Render the canvas to HTML via an inline renderer (same logic as
//      definition.renderer.ts but without Next.js server imports).
//   4. Load HTML into Puppeteer — Chart.js renders chart elements client-side.
//   5. Export PDF, upload to MinIO, update report_execution row, emit WS event.
//
// Note: the worker has its own Prisma client and runner copy under
// apps/worker/src/reports/. The canvas rendering is reimplemented here
// (rather than importing from apps/web) to honour the apps/* isolation rule.
// The shared expression evaluator is imported from @ga10/shared.
//
// Pre-existing broken imports in ocr.job.ts / whisper.job.ts (@/server/queues/*)
// are NOT this job's concern and are not replicated here.

import { Worker } from 'bullmq';
import puppeteer from 'puppeteer';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import { env } from '../env';
import { runQuery } from '../reports/runner';
import {
  type ReportCanvas,
  reportCanvasSchema,
  isColumnBinding,
} from '@ga10/shared';
import {
  type DataSourceRows,
  type EvalContext,
  resolveVariables,
  evaluateExpression,
} from '@ga10/shared/report-canvas/expression';

// ─── Job data shapes (mirrored from the queue definition) ───────────────────

export interface ReportRenderDefinitionJobData {
  definitionId: string;
  canvas: ReportCanvas;
  dataSourceParams: Record<string, Record<string, unknown>>;
  userId: string;
  executionId: string;
}

export interface ReportRenderDefinitionJobResult {
  storageKey: string;
  executionId: string;
}

// ─── S3 / MinIO client ───────────────────────────────────────────────────────

const s3 = new S3Client({
  endpoint: env.MINIO_ENDPOINT,
  region: env.MINIO_REGION,
  forcePathStyle: true,
  credentials: {
    accessKeyId: env.MINIO_ACCESS_KEY,
    secretAccessKey: env.MINIO_SECRET_KEY,
  },
});

// ─── Inline renderer (canvas → HTML) ────────────────────────────────────────
// Duplicated from apps/web's definition.renderer.ts to respect app isolation.

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatValue(value: unknown, format?: string): string {
  if (value === null || value === undefined) return '';
  if (format === 'currency') {
    const n = Number(value);
    return Number.isFinite(n)
      ? n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
      : String(value);
  }
  if (format === 'date') {
    const d = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString();
  }
  return String(value);
}

type AnyElement = ReportCanvas['bands'][number]['elements'][number];

function renderElementHtml(el: AnyElement, ctx: EvalContext): string {
  const baseStyle = `position:absolute;left:${el.x}px;top:${el.y}px;width:${el.w}px;height:${el.h}px`;

  switch (el.type) {
    case 'label':
    case 'text': {
      if (ctx.currentRow) {
        // Escape static template text (excluding token delimiters), then replace
        // tokens with already-escaped column values — avoids double-escaping.
        const safeTemplate = el.text.replace(/\{\{(\w+)\}\}/g, '\x00$1\x00');
        const escapedTemplate = esc(safeTemplate);
        // biome-ignore lint/suspicious/noControlCharactersInRegex: \x00 sentinels isolate template tokens from surrounding text before HTML-escaping
        const interpolated = escapedTemplate.replace(/\x00(\w+)\x00/g, (_: string, col: string) =>
          esc(ctx.currentRow?.[col] ?? ''),
        );
        return `<div style="${baseStyle}">${interpolated}</div>`;
      }
      return `<div style="${baseStyle}">${esc(el.text)}</div>`;
    }

    case 'field': {
      let value: unknown;
      if (isColumnBinding(el.binding)) {
        value = ctx.currentRow
          ? ctx.currentRow[el.binding.column]
          : (ctx.dataSources[el.binding.dataSourceId] ?? [])[0]?.[el.binding.column];
      } else {
        value = ctx.variables[el.binding.variable];
      }
      return `<div style="${baseStyle}">${esc(formatValue(value, el.format))}</div>`;
    }

    case 'table': {
      const rows = ctx.dataSources[el.dataSourceId] ?? [];
      const headers = el.columns
        .map((c) => `<th style="text-align:${c.align ?? 'left'}">${esc(c.header)}</th>`)
        .join('');
      const body = rows
        .map(
          (r) =>
            `<tr>${el.columns.map((c) => `<td>${esc(r[c.column] ?? '')}</td>`).join('')}</tr>`,
        )
        .join('');
      return `<div style="${baseStyle};overflow:auto"><table style="border-collapse:collapse;width:100%"><thead><tr>${headers}</tr></thead><tbody>${body}</tbody></table></div>`;
    }

    case 'kpi': {
      let value: unknown;
      if (isColumnBinding(el.binding)) {
        const rows = ctx.dataSources[el.binding.dataSourceId] ?? [];
        value = rows[0]?.[el.binding.column];
      } else {
        value = ctx.variables[el.binding.variable];
      }
      return `<div style="${baseStyle};display:flex;flex-direction:column;align-items:center;justify-content:center">
  <div style="font-size:2em;font-weight:bold">${esc(formatValue(value, el.format))}</div>
  <div style="font-size:0.85em;color:#6b7280">${esc(el.label)}</div>
</div>`;
    }

    case 'image': {
      let src = '';
      if (el.binding && isColumnBinding(el.binding)) {
        const rows = ctx.dataSources[el.binding.dataSourceId] ?? [];
        src = String(rows[0]?.[el.binding.column] ?? '');
      } else if (el.assetKey) {
        src = el.assetKey;
      }
      const fit = el.fit ?? 'contain';
      return `<div style="${baseStyle}"><img src="${esc(src)}" alt="${esc(el.alt ?? '')}" style="width:100%;height:100%;object-fit:${fit}" /></div>`;
    }

    case 'shape': {
      let inner = '';
      if (el.shape === 'rectangle') {
        inner = `<div style="width:100%;height:100%"></div>`;
      } else if (el.shape === 'ellipse') {
        inner = `<div style="width:100%;height:100%;border-radius:50%"></div>`;
      } else if (el.shape === 'line') {
        inner = `<hr style="margin:0;border-top:1px solid #000" />`;
      }
      return `<div style="${baseStyle}">${inner}</div>`;
    }

    case 'chart': {
      const rows = ctx.dataSources[el.dataSourceId] ?? [];
      const labels = rows.map((r) => esc(String(r[el.categoryColumn] ?? '')));
      const datasets = el.valueColumns.map((col) => ({
        label: col,
        data: rows.map((r) => Number(r[col] ?? 0)),
      }));
      const canvasId = `chart-${el.id.replace(/-/g, '')}`;
      const chartType =
        el.chartType === 'donut' ? 'doughnut' : el.chartType === 'area' ? 'line' : el.chartType;
      const config = JSON.stringify({
        type: chartType,
        data: { labels, datasets },
        options: {
          responsive: false,
          plugins: { title: { display: !!el.title, text: el.title ?? '' } },
        },
      });
      return `<div style="${baseStyle}">
  <canvas id="${canvasId}" width="${el.w}" height="${el.h}"></canvas>
  <script>
    (function(){
      var ctx=document.getElementById('${canvasId}').getContext('2d');
      new Chart(ctx,${config});
    })();
  </script>
</div>`;
    }

    case 'pageBreak':
      return `<div style="page-break-after:always;${baseStyle}"></div>`;

    case 'subreport':
      // UX-INT: wire subreport inline rendering (SD-5 — one level deep, cycle guard)
      return `<!-- subreport:${esc(el.reportDefinitionId)} -->`;

    default: {
      const _exhaustive: never = el;
      return '';
    }
  }
}

const PAGE_SIZE_CSS: Record<string, string> = {
  A4: '210mm 297mm',
  A3: '297mm 420mm',
  A5: '148mm 210mm',
  Letter: '8.5in 11in',
  Legal: '8.5in 14in',
};

function buildHtml(canvas: ReportCanvas, dataSources: DataSourceRows): string {
  const variables = resolveVariables(canvas.variables, dataSources);
  const evalCtx: EvalContext = { dataSources, variables };

  const bandOrder: Array<ReportCanvas['bands'][number]['kind']> = [
    'title',
    'pageHeader',
    'detail',
    'summary',
    'pageFooter',
  ];
  const sortedBands = [...canvas.bands].sort(
    (a, b) => bandOrder.indexOf(a.kind) - bandOrder.indexOf(b.kind),
  );

  const bandsHtml = sortedBands
    .map((band) => {
      if (band.kind === 'detail' && band.repeatsOver) {
        const rows = dataSources[band.repeatsOver] ?? [];
        return rows
          .map((row, idx) => {
            const rowCtx: EvalContext = { ...evalCtx, currentRow: row };
            const elements = band.elements.map((el) => renderElementHtml(el, rowCtx)).join('');
            return `<div class="band band-detail-${idx}" style="position:relative;width:100%;height:${band.height}px;overflow:hidden">${elements}</div>`;
          })
          .join('\n');
      }
      const rowCtx: EvalContext = { ...evalCtx, currentRow: undefined };
      const elements = band.elements.map((el) => renderElementHtml(el, rowCtx)).join('');
      return `<div class="band band-${band.kind}" style="position:relative;width:100%;height:${band.height}px;overflow:hidden">${elements}</div>`;
    })
    .join('\n');

  const hasCharts = canvas.bands.some((b) => b.elements.some((e) => e.type === 'chart'));
  const chartScript = hasCharts
    ? `<script src="https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js"></script>`
    : '';

  const sizeStr = canvas.page.orientation === 'landscape'
    ? PAGE_SIZE_CSS[canvas.page.size]?.split(' ').reverse().join(' ')
    : PAGE_SIZE_CSS[canvas.page.size];
  const { top, right, bottom, left } = canvas.page.margins;
  const pageStyle = `@page{size:${sizeStr ?? '210mm 297mm'};margin:${top}px ${right}px ${bottom}px ${left}px}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>
${pageStyle}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:sans-serif;font-size:14px;color:#111}
table{border-collapse:collapse;width:100%}
th,td{border:1px solid #d1d5db;padding:4px 8px}
th{background:#f3f4f6;font-weight:600}
</style>
${chartScript}
</head>
<body>
${bandsHtml}
</body>
</html>`;
}

// ─── Worker ──────────────────────────────────────────────────────────────────

export const reportRenderDefinitionWorker = new Worker<
  ReportRenderDefinitionJobData,
  ReportRenderDefinitionJobResult
>(
  'report-render-definition',
  async (job) => {
    const { definitionId, canvas: rawCanvas, dataSourceParams, userId, executionId } = job.data;

    // Validate the canvas snapshot.
    const canvas = reportCanvasSchema.parse(rawCanvas);

    await job.updateProgress(10);

    // Fetch all data sources.
    const dataSources: DataSourceRows = {};
    await Promise.all(
      canvas.dataSources.map(async (ds) => {
        const params = dataSourceParams[ds.id] ?? (ds.params as Record<string, unknown> ?? {});
        const raw = await runQuery(prisma, ds.queryKey, params) as { rows?: Record<string, unknown>[] };
        dataSources[ds.id] = Array.isArray(raw.rows) ? raw.rows : [];
      }),
    );

    await job.updateProgress(30);

    // Build HTML.
    const html = buildHtml(canvas, dataSources);

    await job.updateProgress(50);

    // Launch Puppeteer and print PDF.
    let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;
    try {
      browser = await puppeteer.launch({
        headless: true,
        executablePath: process.env.CHROMIUM_PATH ?? undefined,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
      });

      const page = await browser.newPage();

      // waitUntil 'load' — Chart.js CDN scripts execute before the page reports loaded.
      await page.setContent(html, { waitUntil: 'load', timeout: 30_000 });

      await job.updateProgress(70);

      const pageCfg = canvas.page;
      const pdfBuffer = await page.pdf({
        format: pageCfg.size,
        landscape: pageCfg.orientation === 'landscape',
        printBackground: true,
        margin: {
          top: `${pageCfg.margins.top}px`,
          right: `${pageCfg.margins.right}px`,
          bottom: `${pageCfg.margins.bottom}px`,
          left: `${pageCfg.margins.left}px`,
        },
      });

      await browser.close();
      browser = undefined;

      await job.updateProgress(85);

      // Upload to MinIO.
      const storageKey = `reports/definitions/pdf/${definitionId}/${executionId}.pdf`;
      await s3.send(
        new PutObjectCommand({
          Bucket: env.MINIO_BUCKET,
          Key: storageKey,
          Body: pdfBuffer,
          ContentType: 'application/pdf',
        }),
      );

      await job.updateProgress(95);

      // Update the execution row.
      await prisma.report_execution.update({
        where: { id: executionId },
        data: { storageKey, pdfStatus: 'DONE' },
      });

      await job.updateProgress(100);

      // Notify the UI over WebSocket.
      hub.emit(`user:${userId}`, 'job:done', {
        jobId: job.id,
        queue: 'report-render-definition',
        result: { executionId, storageKey },
      });

      logger.info(
        { jobId: job.id, definitionId, executionId, storageKey },
        'report-render-definition: done',
      );

      return { storageKey, executionId };
    } catch (err) {
      await browser?.close().catch(() => undefined);
      await prisma.report_execution.update({
        where: { id: executionId },
        data: { pdfStatus: 'FAILED' },
      }).catch(() => undefined);
      hub.emit(`user:${userId}`, 'job:failed', {
        jobId: job.id,
        queue: 'report-render-definition',
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  },
  { connection: redis, concurrency: 1 },
);

reportRenderDefinitionWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'report-render-definition job failed');
});
