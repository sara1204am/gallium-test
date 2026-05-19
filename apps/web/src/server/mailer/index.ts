// Thin nodemailer wrapper. Used by the passkey-recovery magic-link flow and
// (Tier 1+) the password-reset flow. If SMTP_HOST is unset or the send fails,
// we log a warning and resolve with `{ delivered: false }` so the caller can
// keep its response constant — preventing email-enumeration via send-time
// differences (PASSKEY_RECOVERY_PROPOSAL.md §Security checks).
import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../env';
import { logger } from '../logger';

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (transporter) return transporter;
  if (!env.SMTP_HOST) return null;
  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth:
      env.SMTP_USER && env.SMTP_PASS
        ? { user: env.SMTP_USER, pass: env.SMTP_PASS }
        : undefined,
  });
  return transporter;
}

export interface SendOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface SendResult {
  delivered: boolean;
  messageId?: string;
}

export async function send(opts: SendOptions): Promise<SendResult> {
  const t = getTransporter();
  if (!t) {
    logger.warn({ to: opts.to, subject: opts.subject }, 'mailer: SMTP_HOST unset; skipping send');
    return { delivered: false };
  }
  try {
    const info = await t.sendMail({
      from: env.SMTP_FROM,
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    });
    return { delivered: true, messageId: info.messageId };
  } catch (err) {
    logger.warn({ err, to: opts.to, subject: opts.subject }, 'mailer: send failed');
    return { delivered: false };
  }
}
