import { beforeEach, describe, expect, it, vi } from 'vitest';

// ─── Mocks (hoisted so the factories can reference them at import time) ───────
const { notifAdd, emailAdd, prismaMock } = vi.hoisted(() => ({
  notifAdd: vi.fn(),
  emailAdd: vi.fn(),
  prismaMock: {
    alert: { findMany: vi.fn(), updateMany: vi.fn(), findUnique: vi.fn() },
    user: { findMany: vi.fn() },
    role_mapping: { findMany: vi.fn() },
    user_office: { findMany: vi.fn() },
    alert_user: { upsert: vi.fn() },
  },
}));

vi.mock('bullmq', () => ({
  Queue: class {
    name: string;
    constructor(name: string) {
      this.name = name;
    }
    add = (...args: unknown[]) => (this.name === 'email' ? emailAdd(...args) : notifAdd(...args));
  },
}));
vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../prisma', () => ({ prisma: prismaMock }));

import { runScheduledAlerts } from './alert-scheduled.job';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('runScheduledAlerts', () => {
  it('claims a due alert and fans out to the notification + email queues with priority', async () => {
    prismaMock.alert.findMany.mockResolvedValue([{ id: 'a1' }]);
    prismaMock.alert.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.alert.findUnique.mockResolvedValue({
      id: 'a1',
      title: 'T',
      content: 'C',
      type: 4,
      priority: 3,
      recipients: [{ recipientType: 'role', recipientId: 'r1' }],
    });
    prismaMock.role_mapping.findMany.mockResolvedValue([{ userId: 'u2' }]);
    prismaMock.user_office.findMany.mockResolvedValue([]);
    prismaMock.user.findMany.mockResolvedValue([{ id: 'u2', email: 'u2@example.com' }]);
    prismaMock.alert_user.upsert.mockResolvedValue({});

    await runScheduledAlerts();

    expect(prismaMock.alert.updateMany).toHaveBeenCalledTimes(1); // atomic claim
    expect(prismaMock.alert_user.upsert).toHaveBeenCalledTimes(1);
    expect(notifAdd).toHaveBeenCalledTimes(1);
    expect((notifAdd.mock.calls[0]?.[1] as { priority?: number }).priority).toBe(3);
    expect(emailAdd).toHaveBeenCalledTimes(1);
  });

  it('skips fan-out when the atomic claim is lost (count 0)', async () => {
    prismaMock.alert.findMany.mockResolvedValue([{ id: 'a1' }]);
    prismaMock.alert.updateMany.mockResolvedValue({ count: 0 });

    await runScheduledAlerts();

    expect(prismaMock.alert.findUnique).not.toHaveBeenCalled();
    expect(notifAdd).not.toHaveBeenCalled();
    expect(emailAdd).not.toHaveBeenCalled();
  });
});
