import { describe, expect, it } from 'vitest';
import {
  COUNTDOWN_TICK_MS,
  REFRESH_INTERVAL_MS,
  REFRESH_INTERVAL_S,
  STATUS_META,
  STATUS_ORDER,
  cellClassFor,
  computeTotals,
  errorKindFromStatus,
  failedChipColor,
  fmtNum,
  formatTimestamp,
  isQueueIdle,
  isQueueProblem,
  isQueueProcessing,
  sortQueuesForDisplay,
  tickCountdown,
  type QueueStat,
} from './queue-board.helpers';

function mkQueue(overrides: Partial<QueueStat> = {}): QueueStat {
  return {
    name: 'email',
    waiting: 0,
    active: 0,
    completed: 0,
    failed: 0,
    delayed: 0,
    paused: 0,
    isPaused: false,
    ...overrides,
  };
}

describe('STATUS_META & STATUS_ORDER', () => {
  it('declares exactly 6 status columns in canonical order', () => {
    expect(STATUS_META).toHaveLength(6);
    expect(STATUS_ORDER).toEqual([
      'active',
      'waiting',
      'delayed',
      'paused',
      'completed',
      'failed',
    ]);
  });

  it('every status row maps to a --queue-* CSS token', () => {
    for (const m of STATUS_META) {
      expect(m.token.startsWith('--queue-')).toBe(true);
    }
  });
});

describe('timing constants', () => {
  it('refresh interval is 10 seconds', () => {
    expect(REFRESH_INTERVAL_MS).toBe(10_000);
    expect(REFRESH_INTERVAL_S).toBe(10);
  });

  it('countdown tick is 1 second', () => {
    expect(COUNTDOWN_TICK_MS).toBe(1_000);
  });
});

describe('fmtNum', () => {
  it('renders integers as decimal strings', () => {
    expect(fmtNum(0)).toBe('0');
    expect(fmtNum(7)).toBe('7');
    expect(fmtNum(1234)).toBe('1,234');
    expect(fmtNum(184213)).toBe('184,213');
  });

  it('falls back to "0" for non-finite input', () => {
    expect(fmtNum(Number.NaN)).toBe('0');
    expect(fmtNum(Number.POSITIVE_INFINITY)).toBe('0');
  });
});

describe('computeTotals', () => {
  it('sums active and failed across queues', () => {
    const totals = computeTotals([
      mkQueue({ name: 'email', active: 3, failed: 2 }),
      mkQueue({ name: 'notification', active: 1, failed: 0 }),
      mkQueue({ name: 'report', active: 0, failed: 5 }),
    ]);
    expect(totals.totalActive).toBe(4);
    expect(totals.totalFailed).toBe(7);
  });

  it('returns zeros for an empty list', () => {
    expect(computeTotals([])).toEqual({ totalActive: 0, totalFailed: 0 });
  });
});

describe('failedChipColor', () => {
  it('is red when at least one job failed', () => {
    expect(failedChipColor(1)).toBe('--queue-failed');
    expect(failedChipColor(99)).toBe('--queue-failed');
  });

  it('is green when the system is clean', () => {
    expect(failedChipColor(0)).toBe('--queue-success-soft');
  });
});

describe('cellClassFor', () => {
  it('returns cellZero for any status when the value is 0', () => {
    for (const s of STATUS_ORDER) {
      expect(cellClassFor(s, 0)).toBe('cellZero');
    }
  });

  it('returns cellPos for positive non-failed statuses', () => {
    for (const s of ['active', 'waiting', 'delayed', 'paused', 'completed'] as const) {
      expect(cellClassFor(s, 1)).toBe('cellPos');
      expect(cellClassFor(s, 42)).toBe('cellPos');
    }
  });

  it('returns cellFailedPos for failed > 0', () => {
    expect(cellClassFor('failed', 1)).toBe('cellFailedPos');
    expect(cellClassFor('failed', 100)).toBe('cellFailedPos');
  });

  it('treats negative values as zero', () => {
    expect(cellClassFor('failed', -1)).toBe('cellZero');
  });
});

describe('isQueueProcessing', () => {
  it('is true when active > 0', () => {
    expect(isQueueProcessing(mkQueue({ active: 1 }))).toBe(true);
    expect(isQueueProcessing(mkQueue({ active: 7, failed: 99 }))).toBe(true);
  });

  it('is false when active is 0', () => {
    expect(isQueueProcessing(mkQueue({ failed: 5, waiting: 12 }))).toBe(false);
    expect(isQueueProcessing(mkQueue())).toBe(false);
  });
});

describe('isQueueIdle', () => {
  it('is true when every count is 0', () => {
    expect(isQueueIdle(mkQueue())).toBe(true);
    // isPaused does not affect idleness.
    expect(isQueueIdle(mkQueue({ isPaused: true }))).toBe(true);
  });

  it('is false when any count is positive', () => {
    expect(isQueueIdle(mkQueue({ completed: 1 }))).toBe(false);
    expect(isQueueIdle(mkQueue({ waiting: 3 }))).toBe(false);
    expect(isQueueIdle(mkQueue({ failed: 1 }))).toBe(false);
  });
});

describe('isQueueProblem', () => {
  it('is true when there are failures or the queue is paused', () => {
    expect(isQueueProblem(mkQueue({ failed: 1 }))).toBe(true);
    expect(isQueueProblem(mkQueue({ isPaused: true }))).toBe(true);
  });

  it('is false for a healthy queue', () => {
    expect(isQueueProblem(mkQueue({ active: 5, completed: 100 }))).toBe(false);
    expect(isQueueProblem(mkQueue())).toBe(false);
  });
});

describe('sortQueuesForDisplay', () => {
  it('does not mutate the input', () => {
    const input = [mkQueue({ name: 'a' }), mkQueue({ name: 'b', failed: 1 })];
    const copy = [...input];
    sortQueuesForDisplay(input);
    expect(input).toEqual(copy);
  });

  it('keeps registry order when there are no problems', () => {
    const input = [
      mkQueue({ name: 'a', active: 1 }),
      mkQueue({ name: 'b', completed: 9 }),
      mkQueue({ name: 'c' }),
    ];
    expect(sortQueuesForDisplay(input).map((q) => q.name)).toEqual(['a', 'b', 'c']);
  });

  it('floats problems to the top, failed-count descending', () => {
    const input = [
      mkQueue({ name: 'healthy', active: 2 }),
      mkQueue({ name: 'few-fails', failed: 3 }),
      mkQueue({ name: 'paused', isPaused: true }),
      mkQueue({ name: 'many-fails', failed: 50 }),
    ];
    expect(sortQueuesForDisplay(input).map((q) => q.name)).toEqual([
      'many-fails',
      'few-fails',
      'paused',
      'healthy',
    ]);
  });

  it('orders paused before non-paused when failed counts tie', () => {
    const input = [
      mkQueue({ name: 'fail-only', failed: 5 }),
      mkQueue({ name: 'fail-and-paused', failed: 5, isPaused: true }),
    ];
    expect(sortQueuesForDisplay(input).map((q) => q.name)).toEqual([
      'fail-and-paused',
      'fail-only',
    ]);
  });

  it('preserves incoming order among equal-priority problems', () => {
    const input = [
      mkQueue({ name: 'p1', failed: 2 }),
      mkQueue({ name: 'p2', failed: 2 }),
      mkQueue({ name: 'p3', failed: 2 }),
    ];
    expect(sortQueuesForDisplay(input).map((q) => q.name)).toEqual(['p1', 'p2', 'p3']);
  });
});

describe('errorKindFromStatus', () => {
  it('maps 403 to denied', () => {
    expect(errorKindFromStatus(403)).toBe('denied');
  });

  it('maps any other non-OK status to http', () => {
    expect(errorKindFromStatus(500)).toBe('http');
    expect(errorKindFromStatus(404)).toBe('http');
    expect(errorKindFromStatus(401)).toBe('http');
  });

  it('maps missing/null/undefined to network', () => {
    expect(errorKindFromStatus(null)).toBe('network');
    expect(errorKindFromStatus(undefined)).toBe('network');
  });
});

describe('tickCountdown', () => {
  it('decrements a positive countdown by 1', () => {
    expect(tickCountdown(10)).toBe(9);
    expect(tickCountdown(1)).toBe(0);
  });

  it('clamps at 0', () => {
    expect(tickCountdown(0)).toBe(0);
    expect(tickCountdown(-1)).toBe(0);
  });
});

describe('formatTimestamp', () => {
  it('formats a valid ISO string into a locale time string', () => {
    const iso = '2026-06-03T12:34:56.000Z';
    const out = formatTimestamp(iso, 'en-US');
    // Locale-dependent; just check it contains a time component.
    expect(typeof out).toBe('string');
    expect(out.length).toBeGreaterThan(0);
    expect(out).not.toBe('—');
  });

  it('returns "—" for an invalid ISO string', () => {
    expect(formatTimestamp('not-a-date')).toBe('—');
  });
});
