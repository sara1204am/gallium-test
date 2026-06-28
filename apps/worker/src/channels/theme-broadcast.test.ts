// theme-broadcast subscribes a duplicated Redis connection to theme:updated:*
// and forwards each pmessage to the right hub channel. Redis, hub, and logger
// are mocked so the test captures the registered pmessage handler and drives it.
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

import { initThemeBroadcast } from './theme-broadcast';

function handlerFor(event: string): Handler {
  const entry = sub.on.mock.calls.find((c) => c[0] === event);
  if (!entry) throw new Error(`no handler for ${event}`);
  return entry[1] as Handler;
}

describe('initThemeBroadcast', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initThemeBroadcast();
  });

  it('subscribes a dedicated duplicated connection to the theme pattern', () => {
    expect(duplicate).toHaveBeenCalledOnce();
    expect(sub.psubscribe).toHaveBeenCalledWith('theme:updated:*', expect.any(Function));
  });

  it('maps the global suffix to the broadcast channel', () => {
    handlerFor('pmessage')('p', 'theme:updated:global', JSON.stringify({ v: 1 }));
    expect(hubEmit).toHaveBeenCalledWith('broadcast', 'theme:updated', { v: 1 });
  });

  it('maps an office suffix to that office channel only', () => {
    handlerFor('pmessage')('p', 'theme:updated:off_42', JSON.stringify({ v: 2 }));
    expect(hubEmit).toHaveBeenCalledWith('office:off_42', 'theme:updated', { v: 2 });
  });

  it('falls back to an empty payload on invalid JSON instead of throwing', () => {
    handlerFor('pmessage')('p', 'theme:updated:global', 'not-json');
    expect(hubEmit).toHaveBeenCalledWith('broadcast', 'theme:updated', {});
  });
});
