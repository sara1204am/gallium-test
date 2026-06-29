// Covers initCatalogBroadcast's wiring (the existing catalog-broadcast.test.ts
// only exercises the pure resolveWsChannel helper). Redis/hub/logger are mocked;
// we capture the pmessage handler and drive it.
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

import { initCatalogBroadcast } from './catalog-broadcast';

function handlerFor(event: string): Handler {
  const entry = sub.on.mock.calls.find((c) => c[0] === event);
  if (!entry) throw new Error(`no handler for ${event}`);
  return entry[1] as Handler;
}

describe('initCatalogBroadcast', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initCatalogBroadcast();
  });

  it('subscribes a dedicated duplicated connection to the catalog pattern', () => {
    expect(duplicate).toHaveBeenCalledOnce();
    expect(sub.psubscribe).toHaveBeenCalledWith('catalog:changed:*', expect.any(Function));
  });

  it('forwards a global change to the broadcast channel', () => {
    handlerFor('pmessage')('p', 'catalog:changed:global', JSON.stringify({ n: 1 }));
    expect(hubEmit).toHaveBeenCalledWith('broadcast', 'catalog:changed', { n: 1 });
  });

  it('forwards an office-scoped change to that office channel', () => {
    handlerFor('pmessage')('p', 'catalog:changed:off_9', JSON.stringify({ n: 2 }));
    expect(hubEmit).toHaveBeenCalledWith('office:off_9', 'catalog:changed', { n: 2 });
  });

  it('uses an empty payload on invalid JSON', () => {
    handlerFor('pmessage')('p', 'catalog:changed:global', '<<bad>>');
    expect(hubEmit).toHaveBeenCalledWith('broadcast', 'catalog:changed', {});
  });
});
