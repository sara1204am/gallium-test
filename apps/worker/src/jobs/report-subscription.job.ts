import { Worker, Queue, QueueEvents } from 'bullmq';
import { startOfMonth, endOfMonth, subMonths, subDays, startOfDay } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import nodemailer from 'nodemailer';
import { redis } from '../redis';
import { logger } from '../logger';
import { hub } from '../ws/hub';
import { prisma } from '../prisma';
import { env } from '../env';

interface SubscriptionJobData {
  subscriptionId: string;
}

const DYNAMIC_EXPRS = [
  'inicio_mes_anterior', 'fin_mes_anterior',
  'inicio_mes_actual', 'fin_mes_actual',
  'hace_7_dias', 'hace_30_dias',
  'hoy', 'ayer',
] as const;

type DynamicDateExpr = typeof DYNAMIC_EXPRS[number];

function resolveDynamicParam(expr: string, executionDate: Date, timezone: string): Date {
  const z = toZonedTime(executionDate, timezone);
  switch (expr as DynamicDateExpr) {
    case 'inicio_mes_anterior': return startOfMonth(subMonths(z, 1));
    case 'fin_mes_anterior':    return endOfMonth(subMonths(z, 1));
    case 'inicio_mes_actual':   return startOfMonth(z);
    case 'fin_mes_actual':      return endOfMonth(z);
    case 'hace_7_dias':         return subDays(z, 7);
    case 'hace_30_dias':        return subDays(z, 30);
    case 'hoy':                 return startOfDay(z);
    case 'ayer':                return startOfDay(subDays(z, 1));
    default:                    return new Date(expr);
  }
}

// Resolve dynamic date tokens (hoy, inicio_mes_anterior, …) into concrete dates
// within the subscription's timezone, keeping the ParamsMap shape. The actual
// datasource data is resolved server-side (RLS) via the web internal endpoint.
function resolveDateParams(
  params: Record<string, Record<string, unknown>>,
  executionDate: Date,
  timezone: string,
): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [dsId, dsParams] of Object.entries(params)) {
    const row: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(dsParams)) {
      row[key] = typeof val === 'string' && (DYNAMIC_EXPRS as readonly string[]).includes(val)
        ? resolveDynamicParam(val, executionDate, timezone)
        : val;
    }
    out[dsId] = row;
  }
  return out;
}

// Resolve the template's datasources into REAL rows via the trusted web endpoint
// (the resolver is web-only and applies row-level security for `userId`).
async function resolveReportData(
  templateId: string,
  params: Record<string, Record<string, unknown>>,
  userId: string,
): Promise<Record<string, unknown[]>> {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
  const res = await fetch(`${base}/api/reports/internal/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-internal-secret': process.env.INTERNAL_API_SECRET ?? '' },
    body: JSON.stringify({ templateId, params, userId }),
  });
  if (!res.ok) {
    throw new Error(`internal resolve failed: ${res.status} ${await res.text().catch(() => '')}`);
  }
  const data = (await res.json()) as { resolvedData: Record<string, unknown[]> };
  return data.resolvedData;
}

const reportGenerateQueue = new Queue('report-generate', {
  connection: redis,
});
const reportGenerateEvents = new QueueEvents('report-generate', { connection: redis });

const transporter = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: false,
  auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
});

export const reportSubscriptionWorker = new Worker<SubscriptionJobData>(
  'report-subscription',
  async (job) => {
    const { subscriptionId } = job.data;
    const executionDate = new Date();

    const sub = await prisma.reportSubscription.findUnique({
      where: { id: subscriptionId },
    });

    if (!sub || sub.status !== 'ACTIVE') {
      logger.info({ subscriptionId, status: sub?.status }, 'report-subscription: skipping inactive sub');
      return;
    }

    const execution = await prisma.subscriptionExecution.create({
      data: {
        subscriptionId,
        status: 'running',
      },
    });

    try {
      const resolvedParams = resolveDateParams(
        sub.params as Record<string, Record<string, unknown>>,
        executionDate,
        sub.timezone,
      );
      const resolvedData = await resolveReportData(sub.templateId, resolvedParams, sub.userId);

      const generatedReport = await prisma.generatedReport.create({
        data: {
          templateId: sub.templateId,
          status: 'pending',
          params: sub.params as never,
          output: 'pdf',
          engine: 'backend',
          requestedBy: `subscription:${subscriptionId}`,
        },
      });

      const generateJob = await reportGenerateQueue.add('generate', {
        generatedReportId: generatedReport.id,
        templateId: sub.templateId,
        resolvedData,
        output: 'pdf',
        engine: 'backend',
        userId: sub.userId,
      });

      // Wait for the generate job to complete (max 5 min)
      await generateJob.waitUntilFinished(reportGenerateEvents, 300000);

      const completed = await prisma.generatedReport.findUniqueOrThrow({
        where: { id: generatedReport.id },
      });

      if (completed.status !== 'done' || !completed.filePath) {
        throw new Error(completed.errorMessage ?? 'Report generation failed');
      }

      // Deliver
      const delivery = sub.delivery as { channel: string; email?: string; webhookUrl?: string };

      if ((delivery.channel === 'email' || delivery.channel === 'both') && delivery.email) {
        const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
        // Public, token-based link (works without an app session — the recipient
        // is not the requester). Falls back to the authed id route if no hash.
        const downloadUrl = completed.hash
          ? `${appUrl}/api/reports/download/public/${completed.hash}`
          : `${appUrl}/api/reports/download/${completed.id}`;
        await transporter.sendMail({
          from: env.SMTP_FROM,
          to: delivery.email,
          subject: `Reporte ${sub.name} listo`,
          text: `Tu reporte está listo. Descárgalo en: ${downloadUrl}`,
          html: `<p>Tu reporte <strong>${sub.name}</strong> está listo.</p><p><a href="${downloadUrl}">Descargar reporte</a></p>`,
        });
      }

      await prisma.subscriptionExecution.update({
        where: { id: execution.id },
        data: { status: 'success', generatedId: completed.id },
      });

      await prisma.reportSubscription.update({
        where: { id: subscriptionId },
        data: { lastRunAt: executionDate },
      });

      hub.emit(`user:${sub.userId}`, 'subscription:executed', {
        subscriptionId,
        status: 'success',
        generatedId: completed.id,
      });

      logger.info({ subscriptionId, generatedReportId: completed.id }, 'report-subscription: done');
    } catch (err) {
      logger.error({ err, subscriptionId, executionId: execution.id }, 'report-subscription: failed');

      await prisma.subscriptionExecution.update({
        where: { id: execution.id },
        data: { status: 'failed', errorMessage: err instanceof Error ? err.message : 'Unknown error' },
      }).catch(() => undefined);

      hub.emit(`user:${sub.userId}`, 'subscription:executed', {
        subscriptionId,
        status: 'failed',
        error: err instanceof Error ? err.message : 'Unknown error',
      });

      throw err;
    }
  },
  { connection: redis, concurrency: 2 },
);

reportSubscriptionWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'report-subscription worker: job failed');
});
