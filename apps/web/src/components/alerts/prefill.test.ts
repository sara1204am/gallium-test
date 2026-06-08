import { describe, expect, it } from 'vitest';
import { alertInitialFromParams } from './prefill';

const sp = (qs: string) => new URLSearchParams(qs);

describe('alertInitialFromParams', () => {
  it('maps title/content/scheduledAt and defaults type/priority', () => {
    const r = alertInitialFromParams(sp('title=Hi&content=Body&scheduledAt=2026-06-09T09:00'));
    expect(r).toMatchObject({ title: 'Hi', content: 'Body', type: 1, priority: 1, scheduledAt: '2026-06-09T09:00' });
  });

  it('parses numeric type and priority', () => {
    const r = alertInitialFromParams(sp('type=3&priority=2'));
    expect(r.type).toBe(3);
    expect(r.priority).toBe(2);
  });

  it('parses role/user recipients and "all"', () => {
    const r = alertInitialFromParams(sp('recipients=role:north&recipients=user:abc&recipients=all'));
    expect(r.recipients).toEqual([
      { type: 'role', id: 'north' },
      { type: 'user', id: 'abc' },
      { type: 'all' },
    ]);
  });

  it('drops malformed recipients (unknown type / missing id / empty)', () => {
    const r = alertInitialFromParams(sp('recipients=bogus:x&recipients=role:&recipients='));
    expect(r.recipients).toEqual([]);
  });

  it('returns null scheduledAt when absent', () => {
    expect(alertInitialFromParams(sp('title=x')).scheduledAt).toBeNull();
  });
});
