import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    broadcasting: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    broadcastRecipient: { createMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock('@/server/prisma', () => ({ prisma: prismaMock }));

const findOwnedTemplate = vi.fn();
vi.mock('@/server/services/report-template.service', () => ({
  findOwnedTemplate: (...a: unknown[]) => findOwnedTemplate(...a),
}));

const resolveRecipients = vi.fn();
vi.mock('@/server/reports/broadcasting/resolve-recipients', () => ({
  resolveRecipients: (...a: unknown[]) => resolveRecipients(...a),
  MAX_BROADCAST_RECIPIENTS: 3,
}));

const startBroadcast = vi.fn();
const retryFailedBroadcast = vi.fn();
vi.mock('@/server/reports/scheduler/broadcaster', () => ({
  startBroadcast: (...a: unknown[]) => startBroadcast(...a),
  retryFailedBroadcast: (...a: unknown[]) => retryFailedBroadcast(...a),
}));

import {
  listBroadcasts,
  createBroadcast,
  getBroadcastDetail,
  setBroadcastStatus,
  startBroadcastRun,
  retryBroadcastRun,
  getBroadcastProgress,
} from './report-broadcasting.service';
import { NotFoundError, ValidationError } from '@/server/http/errors';

const ctx = {} as never;

const baseInput = {
  name: 'Q1',
  templateId: 't1',
  params: {},
  delivery: { channel: 'email' as const },
  recipients: [{ externalId: 'e1', name: 'Ana', email: 'a@x.com' }],
};

beforeEach(() => {
  vi.clearAllMocks();
  // $transaction runs the callback against the same prisma mock (tx === prisma).
  prismaMock.$transaction.mockImplementation(async (fn: (tx: typeof prismaMock) => unknown) => fn(prismaMock));
});

describe('listBroadcasts', () => {
  it('scopes the query to the requesting user', () => {
    prismaMock.broadcasting.findMany.mockReturnValue('rows');
    expect(listBroadcasts('u1')).toBe('rows');
    expect(prismaMock.broadcasting.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { requestedBy: 'u1' } }),
    );
  });
});

describe('createBroadcast', () => {
  it('rejects when the template is not owned', async () => {
    findOwnedTemplate.mockResolvedValue(null);
    await expect(createBroadcast(ctx, 'u1', baseInput)).rejects.toMatchObject({
      constructor: ValidationError, details: { code: 'template_not_found' },
    });
  });

  it('rejects when no recipients resolve', async () => {
    findOwnedTemplate.mockResolvedValue({ id: 't1' });
    await expect(
      createBroadcast(ctx, 'u1', { ...baseInput, recipients: [] }),
    ).rejects.toMatchObject({ details: { code: 'no_recipients_resolved' } });
  });

  it('rejects when recipients exceed the cap', async () => {
    findOwnedTemplate.mockResolvedValue({ id: 't1' });
    const many = Array.from({ length: 4 }, (_, i) => ({ externalId: `e${i}`, name: `n${i}` }));
    await expect(
      createBroadcast(ctx, 'u1', { ...baseInput, recipients: many }),
    ).rejects.toMatchObject({ details: { code: 'too_many_recipients' } });
  });

  it('resolves recipients server-side from a recipientSource', async () => {
    findOwnedTemplate.mockResolvedValue({ id: 't1' });
    resolveRecipients.mockResolvedValue([{ externalId: 'r1', name: 'R' }]);
    prismaMock.broadcasting.create.mockResolvedValue({ id: 'bc1' });
    const { recipients: _drop, ...rest } = baseInput;
    void _drop;
    await createBroadcast(ctx, 'u1', {
      ...rest,
      recipientSource: { source: 'beneficiaries', filters: {}, bindingParam: 'p' },
    });
    expect(resolveRecipients).toHaveBeenCalledWith(ctx, 'beneficiaries', {}, 'p');
    expect(prismaMock.broadcastRecipient.createMany).toHaveBeenCalled();
  });

  it('creates the broadcast + recipient rows atomically', async () => {
    findOwnedTemplate.mockResolvedValue({ id: 't1' });
    prismaMock.broadcasting.create.mockResolvedValue({ id: 'bc1' });
    const res = await createBroadcast(ctx, 'u1', baseInput);
    expect(res).toEqual({ id: 'bc1' });
    expect(prismaMock.broadcasting.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ requestedBy: 'u1', totalCount: 1 }) }),
    );
    expect(prismaMock.broadcastRecipient.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [expect.objectContaining({ broadcastingId: 'bc1', externalId: 'e1', email: 'a@x.com' })],
      }),
    );
  });
});

describe('getBroadcastDetail', () => {
  it('throws NotFound when absent', async () => {
    prismaMock.broadcasting.findUnique.mockResolvedValue(null);
    await expect(getBroadcastDetail('x')).rejects.toBeInstanceOf(NotFoundError);
  });
  it('returns the broadcast with recipients', async () => {
    prismaMock.broadcasting.findUnique.mockResolvedValue({ id: 'bc1', recipients: [] });
    await expect(getBroadcastDetail('bc1')).resolves.toMatchObject({ id: 'bc1' });
  });
});

describe('setBroadcastStatus', () => {
  it('throws NotFound when absent', async () => {
    prismaMock.broadcasting.findUnique.mockResolvedValue(null);
    await expect(setBroadcastStatus('x', 'paused')).rejects.toBeInstanceOf(NotFoundError);
  });
  it('updates the status when present', async () => {
    prismaMock.broadcasting.findUnique.mockResolvedValue({ id: 'bc1' });
    prismaMock.broadcasting.update.mockResolvedValue({ id: 'bc1', status: 'cancelled' });
    await setBroadcastStatus('bc1', 'cancelled');
    expect(prismaMock.broadcasting.update).toHaveBeenCalledWith({ where: { id: 'bc1' }, data: { status: 'cancelled' } });
  });
});

describe('startBroadcastRun', () => {
  it('throws NotFound when absent', async () => {
    prismaMock.broadcasting.findUnique.mockResolvedValue(null);
    await expect(startBroadcastRun('x', [] as never)).rejects.toBeInstanceOf(NotFoundError);
  });
  it('rejects a non-pending broadcast', async () => {
    prismaMock.broadcasting.findUnique.mockResolvedValue({ id: 'bc1', status: 'done' });
    await expect(startBroadcastRun('bc1', [] as never)).rejects.toMatchObject({ details: { code: 'invalid_state' } });
    expect(startBroadcast).not.toHaveBeenCalled();
  });
  it('kicks off the broadcaster for a pending run', async () => {
    prismaMock.broadcasting.findUnique.mockResolvedValue({ id: 'bc1', status: 'pending' });
    await startBroadcastRun('bc1', ['m'] as never);
    expect(startBroadcast).toHaveBeenCalledWith('bc1', ['m']);
  });
});

describe('retryBroadcastRun', () => {
  it('throws NotFound when absent', async () => {
    prismaMock.broadcasting.findUnique.mockResolvedValue(null);
    await expect(retryBroadcastRun('x', [] as never)).rejects.toBeInstanceOf(NotFoundError);
  });
  it('rejects retrying a still-running broadcast', async () => {
    prismaMock.broadcasting.findUnique.mockResolvedValue({ id: 'bc1', status: 'pending' });
    await expect(retryBroadcastRun('bc1', [] as never)).rejects.toMatchObject({ details: { code: 'invalid_state' } });
  });
  it('rejects when nothing was retried', async () => {
    prismaMock.broadcasting.findUnique.mockResolvedValue({ id: 'bc1', status: 'failed' });
    retryFailedBroadcast.mockResolvedValue(0);
    await expect(retryBroadcastRun('bc1', [] as never)).rejects.toMatchObject({ details: { code: 'no_failed_recipients' } });
  });
  it('returns the number re-queued', async () => {
    prismaMock.broadcasting.findUnique.mockResolvedValue({ id: 'bc1', status: 'done' });
    retryFailedBroadcast.mockResolvedValue(2);
    await expect(retryBroadcastRun('bc1', ['m'] as never)).resolves.toBe(2);
  });
});

describe('getBroadcastProgress', () => {
  it('selects only the counter columns', () => {
    prismaMock.broadcasting.findUnique.mockReturnValue('progress');
    expect(getBroadcastProgress('bc1')).toBe('progress');
    expect(prismaMock.broadcasting.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'bc1' } }),
    );
  });
});
