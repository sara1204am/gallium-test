import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../repositories/portal-help.repository', () => ({
  listFaqs: vi.fn(),
  listTickets: vi.fn(),
  getTicket: vi.fn(),
  createTicket: vi.fn(),
  replyToTicket: vi.fn(),
  closeTicket: vi.fn(),
}));

import * as repo from '../repositories/portal-help.repository';
import {
  getFaqs,
  getTickets,
  getTicketDetail,
  submitTicket,
  replyTicket,
  closeOwnTicket,
} from './portal-help.service';
import { ForbiddenError, NotFoundError } from '../http/errors';
import type { RequestContext } from '../http/context';

const ctx = { prisma: {} as never } as unknown as RequestContext;
const now = new Date('2030-01-01T00:00:00.000Z');

const ticketRow = {
  id: 't1', number: 7, subject: 'Help', categoryCt: null, status: 'OPEN',
  priority: 'normal', unreadByBeneficiary: false, createdAt: now, updatedAt: now,
  messages: [{ id: 'm1', authorType: 'beneficiary', authorName: null, body: 'hi', createdAt: now }],
};

beforeEach(() => vi.clearAllMocks());

describe('getFaqs', () => {
  it('maps repository rows to FAQ DTOs', async () => {
    vi.mocked(repo.listFaqs).mockResolvedValue([
      { id: 'f1', categoryCt: 'c', question: 'Q', answer: 'A', sortOrder: 2 },
    ] as never);
    const res = await getFaqs(ctx, { categoryCt: 'c' });
    expect(res).toEqual([{ id: 'f1', categoryCt: 'c', question: 'Q', answer: 'A', sortOrder: 2 }]);
    expect(repo.listFaqs).toHaveBeenCalledWith(ctx.prisma, { categoryCt: 'c' });
  });
});

describe('getTickets', () => {
  it('clamps page>=1 and limit to [1,50], mapping rows to DTOs', async () => {
    vi.mocked(repo.listTickets).mockResolvedValue({ tickets: [ticketRow], total: 1 } as never);
    const res = await getTickets(ctx, 'b1', { page: 0, limit: 999 });
    expect(res.page).toBe(1);
    expect(res.limit).toBe(50);
    expect(res.total).toBe(1);
    expect(res.tickets[0]).toMatchObject({ id: 't1', number: 7, createdAt: now.toISOString() });
    // beneficiaryId is forwarded as the scope arg.
    expect(repo.listTickets).toHaveBeenCalledWith(ctx.prisma, 'b1', expect.objectContaining({ page: 1, limit: 50 }));
  });

  it('applies the default page/limit when none supplied', async () => {
    vi.mocked(repo.listTickets).mockResolvedValue({ tickets: [], total: 0 } as never);
    const res = await getTickets(ctx, 'b1');
    expect(res).toMatchObject({ page: 1, limit: 20 });
  });
});

describe('getTicketDetail', () => {
  it('throws NotFound when the ticket is not the beneficiary own', async () => {
    vi.mocked(repo.getTicket).mockResolvedValue(null);
    await expect(getTicketDetail(ctx, 't1', 'b1')).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.getTicket).toHaveBeenCalledWith(ctx.prisma, 't1', 'b1');
  });

  it('returns the ticket with mapped messages', async () => {
    vi.mocked(repo.getTicket).mockResolvedValue(ticketRow as never);
    const res = await getTicketDetail(ctx, 't1', 'b1');
    expect(res.messages).toEqual([
      { id: 'm1', authorType: 'beneficiary', authorName: null, body: 'hi', createdAt: now.toISOString() },
    ]);
  });
});

describe('submitTicket', () => {
  it('creates a ticket with authorName cleared and returns the detail DTO', async () => {
    vi.mocked(repo.createTicket).mockResolvedValue(ticketRow as never);
    const res = await submitTicket(ctx, 'b1', { subject: 'S', body: 'B' });
    expect(res.id).toBe('t1');
    expect(repo.createTicket).toHaveBeenCalledWith(
      ctx.prisma, 'b1', expect.objectContaining({ subject: 'S', body: 'B', authorName: undefined }),
    );
  });
});

describe('replyTicket', () => {
  it('throws Forbidden when the ticket is closed or not owned', async () => {
    vi.mocked(repo.replyToTicket).mockResolvedValue(null);
    await expect(replyTicket(ctx, 't1', 'b1', 'hi')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('returns the new message DTO on success', async () => {
    vi.mocked(repo.replyToTicket).mockResolvedValue({
      id: 'm2', authorType: 'beneficiary', authorName: 'Ana', body: 'reply', createdAt: now,
    } as never);
    const res = await replyTicket(ctx, 't1', 'b1', 'reply');
    expect(res).toEqual({ id: 'm2', authorType: 'beneficiary', authorName: 'Ana', body: 'reply', createdAt: now.toISOString() });
  });
});

describe('closeOwnTicket', () => {
  it('throws NotFound when nothing was closed', async () => {
    vi.mocked(repo.closeTicket).mockResolvedValue(false as never);
    await expect(closeOwnTicket(ctx, 't1', 'b1')).rejects.toBeInstanceOf(NotFoundError);
  });
  it('resolves when the ticket is closed', async () => {
    vi.mocked(repo.closeTicket).mockResolvedValue(true as never);
    await expect(closeOwnTicket(ctx, 't1', 'b1')).resolves.toBeUndefined();
  });
});
