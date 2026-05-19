// SMS adapter — used by the beneficiary-portal OTP flow. Stub provider in
// dev/tests writes the message body to the logger (so a developer can copy
// the code from terminal); Vonage provider is used in prod. Failures are
// swallowed and surfaced as `{ delivered: false }` so the calling service
// can keep the response shape constant (anti-enumeration / anti-timing).
//
// Vonage WhatsApp was explicitly dropped on 2026-05-09 — this adapter
// supports SMS only. If WhatsApp is ever reinstated, add a `channel` field
// to `SendSmsOpts` and branch on it inside `sendViaVonage`.
import { Vonage } from '@vonage/server-sdk';
import { env } from '../env';
import { logger } from '../logger';

export interface SendSmsOpts {
  to: string; // E.164, e.g. +34600123456
  body: string;
}

export interface SendSmsResult {
  delivered: boolean;
  messageId?: string;
}

let vonageClient: Vonage | null = null;
function getVonageClient(): Vonage | null {
  if (vonageClient) return vonageClient;
  if (!env.VONAGE_API_KEY || !env.VONAGE_API_SECRET) return null;
  vonageClient = new Vonage({
    apiKey: env.VONAGE_API_KEY,
    apiSecret: env.VONAGE_API_SECRET,
  });
  return vonageClient;
}

async function sendViaStub(opts: SendSmsOpts): Promise<SendSmsResult> {
  logger.info({ to: maskPhone(opts.to), body: opts.body }, 'sms:stub — outbound SMS');
  return { delivered: true, messageId: `stub-${Date.now()}` };
}

async function sendViaVonage(opts: SendSmsOpts): Promise<SendSmsResult> {
  const client = getVonageClient();
  if (!client) {
    logger.warn({ to: maskPhone(opts.to) }, 'sms:vonage — credentials missing; skipping send');
    return { delivered: false };
  }
  try {
    const res = await client.sms.send({ to: opts.to, from: env.VONAGE_FROM, text: opts.body });
    const first = res.messages?.[0];
    if (!first || first.status !== '0') {
      logger.warn({ to: maskPhone(opts.to), res }, 'sms:vonage — non-zero status');
      return { delivered: false };
    }
    return { delivered: true, messageId: first.messageId };
  } catch (err) {
    logger.warn({ err, to: maskPhone(opts.to) }, 'sms:vonage — send failed');
    return { delivered: false };
  }
}

export async function sendSms(opts: SendSmsOpts): Promise<SendSmsResult> {
  if (env.SMS_PROVIDER === 'vonage') return sendViaVonage(opts);
  return sendViaStub(opts);
}

function maskPhone(phone: string): string {
  if (phone.length <= 4) return '***';
  return `${phone.slice(0, 3)}***${phone.slice(-2)}`;
}
