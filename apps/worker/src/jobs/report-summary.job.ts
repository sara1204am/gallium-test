import { Worker } from 'bullmq';
import OpenAI from 'openai';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import { env } from '../env';

interface ReportSummaryJobData {
  executionId: string;
  userId: string;
  htmlSample: string;
  language?: string;
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const SYSTEM_PROMPT = `
You are a data analyst summarising a business report.
Write 2–4 sentences highlighting the most important pattern or insight in the data.
Mention at least one specific data point (a number, percentage, or named category).
Do not repeat the report title verbatim. Do not fabricate data.
`.trim();

export const reportSummaryWorker = new Worker<ReportSummaryJobData>(
  'report-summary',
  async (job) => {
    const { executionId, userId, htmlSample, language = 'en' } = job.data;

    if (!env.OPENAI_API_KEY) {
      logger.warn({ jobId: job.id }, 'report-summary: OPENAI_API_KEY not set, skipping');
      return;
    }

    await job.updateProgress(10);

    const textSample = stripHtmlTags(htmlSample).slice(0, 6000);
    if (!textSample.trim()) {
      logger.warn({ jobId: job.id, executionId }, 'report-summary: empty text after stripping HTML');
      return;
    }

    const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY, timeout: 30_000 });

    await job.updateProgress(30);

    const langName: Record<string, string> = {
      es: 'Spanish', fr: 'French', pt: 'Portuguese', de: 'German', it: 'Italian', ar: 'Arabic',
    };

    const userMsg = `Report content (text excerpt):\n${textSample}\n\nWrite a short insight paragraph in ${langName[language] ?? 'English'}.`;

    const response = await openai.chat.completions.create({
      model: env.AI_MODEL ?? 'gpt-4o-mini',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userMsg },
      ],
      max_completion_tokens: 300,
    });

    await job.updateProgress(80);

    const summary = response.choices[0]?.message?.content?.trim() ?? '';
    if (!summary) {
      logger.warn({ jobId: job.id, executionId }, 'report-summary: empty LLM response');
      return;
    }

    await prisma.report_execution.update({
      where: { id: executionId },
      data: { aiSummary: summary },
    });

    await job.updateProgress(100);

    hub.emit(`user:${userId}`, 'job:done', {
      jobId: job.id,
      queue: 'report-summary',
      result: { executionId, summary },
    });

    logger.info({ jobId: job.id, executionId, chars: summary.length }, 'report-summary: done');
  },
  { connection: redis, concurrency: 2 },
);

reportSummaryWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'report-summary job failed');
});
