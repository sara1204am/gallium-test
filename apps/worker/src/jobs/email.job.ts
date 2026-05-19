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

export const emailWorker = new Worker<EmailJobData>(
  'email',
  async (job) => {
    const { to, subject, text, html } = job.data;
    await transporter.sendMail({
      from: env.SMTP_FROM,
      to,
      subject,
      text,
      html,
    });
    logger.info({ jobId: job.id, to }, 'email: sent');
  },
  { connection: redis, concurrency: 2 },
);

emailWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'email job failed');
});
