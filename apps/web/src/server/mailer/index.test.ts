import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// nodemailer is mocked at the boundary — no real SMTP transport is created.
const sendMail = vi.fn();
const createTransport = vi.fn((..._a: unknown[]) => ({ sendMail }));
vi.mock('nodemailer', () => ({
  default: { createTransport: (...a: unknown[]) => createTransport(...a) },
}));

const warn = vi.fn();
vi.mock('../logger', () => ({ logger: { warn: (...a: unknown[]) => warn(...a) } }));

// `env` is read at send-time via getTransporter; mock it so we can toggle SMTP_HOST.
const envMock: Record<string, unknown> = {};
vi.mock('../env', () => ({ env: envMock }));

const FULL_ENV = {
  SMTP_HOST: 'smtp.example.com',
  SMTP_PORT: 587,
  SMTP_USER: 'user',
  SMTP_PASS: 'pass',
  SMTP_FROM: 'noreply@example.com',
};

function setEnv(over: Record<string, unknown>): void {
  for (const k of Object.keys(envMock)) delete envMock[k];
  Object.assign(envMock, over);
}

async function freshSend() {
  // The module memoizes the transporter in module scope — reset modules so each
  // test re-evaluates getTransporter against the current env.
  vi.resetModules();
  return (await import('./index')).send;
}

const opts = { to: 'rcpt@example.com', subject: 'Hi', text: 'body', html: '<p>body</p>' };

describe('mailer send()', () => {
  beforeEach(() => {
    sendMail.mockReset();
    createTransport.mockClear();
    warn.mockReset();
  });
  afterEach(() => setEnv({}));

  it('returns { delivered: false } and warns when SMTP_HOST is unset', async () => {
    setEnv({ ...FULL_ENV, SMTP_HOST: undefined });
    const send = await freshSend();
    const res = await send(opts);
    expect(res).toEqual({ delivered: false });
    expect(createTransport).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('sends and returns delivered + messageId on success', async () => {
    setEnv(FULL_ENV);
    sendMail.mockResolvedValue({ messageId: 'msg-1' });
    const send = await freshSend();
    const res = await send(opts);
    expect(res).toEqual({ delivered: true, messageId: 'msg-1' });
    expect(sendMail).toHaveBeenCalledWith({
      from: 'noreply@example.com',
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    });
  });

  it('uses auth only when both user and pass are present', async () => {
    setEnv({ ...FULL_ENV, SMTP_USER: undefined, SMTP_PASS: undefined });
    sendMail.mockResolvedValue({ messageId: 'm' });
    const send = await freshSend();
    await send(opts);
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ host: 'smtp.example.com', port: 587, secure: false, auth: undefined }),
    );
  });

  it('sets secure:true when port is 465', async () => {
    setEnv({ ...FULL_ENV, SMTP_PORT: 465 });
    sendMail.mockResolvedValue({ messageId: 'm' });
    const send = await freshSend();
    await send(opts);
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ secure: true }));
  });

  it('memoizes the transporter across calls', async () => {
    setEnv(FULL_ENV);
    sendMail.mockResolvedValue({ messageId: 'm' });
    const send = await freshSend();
    await send(opts);
    await send(opts);
    expect(createTransport).toHaveBeenCalledTimes(1);
  });

  it('returns { delivered: false } and warns when sendMail rejects', async () => {
    setEnv(FULL_ENV);
    sendMail.mockRejectedValue(new Error('smtp down'));
    const send = await freshSend();
    const res = await send(opts);
    expect(res).toEqual({ delivered: false });
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
