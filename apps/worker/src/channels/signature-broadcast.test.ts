// signature-broadcast forwards Redis report:signature:{userId} events to the
// per-user hub channel. Redis/hub/logger mocked; we capture the pmessage handler.
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Handler = (...args: unknown[]) => void;
const { sub, duplicate, hubEmit } = vi.hoisted(() => {
  const sub = {
    psubscribe: vi.fn((_pattern: string, cb: (err: Error | null) => void) => cb(null)),
    on: vi.fn(),
  };
  return { sub, duplicate: vi.fn(() => sub), hubEmit: vi.fn() };
});
vi.mock('../redis', () => ({ redis: { duplicate } }));
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { initSignatureBroadcast } from './signature-broadcast';

function handlerFor(event: string): Handler {
  const entry = sub.on.mock.calls.find((c) => c[0] === event);
  if (!entry) throw new Error(`no handler for ${event}`);
  return entry[1] as Handler;
}

describe('initSignatureBroadcast', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initSignatureBroadcast();
  });

  it('subscribes a dedicated duplicated connection to the signature pattern', () => {
    expect(duplicate).toHaveBeenCalledOnce();
    expect(sub.psubscribe).toHaveBeenCalledWith('report:signature:*', expect.any(Function));
  });

  it('forwards the event to the originating user channel', () => {
    handlerFor('pmessage')('p', 'report:signature:user_7', JSON.stringify({ ok: true }));
    expect(hubEmit).toHaveBeenCalledWith('user:user_7', 'report:signature', { ok: true });
  });

  it('uses an empty payload when the message is not valid JSON', () => {
    handlerFor('pmessage')('p', 'report:signature:user_7', '{bad');
    expect(hubEmit).toHaveBeenCalledWith('user:user_7', 'report:signature', {});
  });
});
