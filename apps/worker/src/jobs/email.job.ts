import { Worker } from 'bullmq';
import { redis } from '../redis';
import { logger } from '../logger';
import { env } from '../env';
import nodemailer from 'nodemailer';

interface EmailJobData {
  to: string;
  subject: string;
  text: string;
  html: string;
}

const transporter = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: false,
  auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
});

// Idempotency window. BullMQ retries reuse the same job.id, so a retry after a
// successful send-but-crashed-ack sees this marker and skips the resend. 24h
// comfortably covers the retry/backoff window.
// ponytail: Redis SETNX-style guard, not a transactional outbox — if the marker
// write itself fails, the next retry may resend (rare, and still strictly better
// than today's unconditional resend). Upgrade to an outbox only if duplicate
// sends are ever observed in practice.
const SENT_TTL_SEC = 86_400;

export const emailWorker = new Worker<EmailJobData>(
  'email',
  async (job) => {
    const sentKey = `email:sent:${job.id}`;
    if (await redis.get(sentKey)) {
      logger.info({ jobId: job.id }, 'email: already sent, skipping (idempotent retry)');
      return;
    }
    const { to, subject, text, html } = job.data;
    await transporter.sendMail({
      from: env.SMTP_FROM,
      to,
      subject,
      text,
      html,
    });
    // Mark only AFTER a successful send: a send failure leaves no marker, so the
    // job's normal retry still fires.
    await redis.set(sentKey, '1', 'EX', SENT_TTL_SEC);
    logger.info({ jobId: job.id, to }, 'email: sent');
  },
  { connection: redis, concurrency: 2 },
);

emailWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'email job failed');
});
