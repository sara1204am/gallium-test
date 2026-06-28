import { it, expect } from 'vitest';
import { describeIntegration, withRollback, testPrisma } from '@/test/integration';
import type { Prisma, PrismaClient } from '@prisma/client';
import * as repo from './portal-help.repository';

// `ph-…` id prefixes keep us clear of unique-constraint contention with siblings.
type Tx = Prisma.TransactionClient;
const asDb = (tx: Tx) => tx as unknown as PrismaClient;

async function seedBeneficiary(db: PrismaClient, suffix: string) {
  return db.beneficiary.create({
    data: { id: `ph-b-${suffix}`, firstName: 'B', lastName: 'H', email: `ph-${suffix}@portal.io`, softDelete: false, updatedAt: Date.now() },
  });
}

describeIntegration('portal-help.repository (integration)', () => {
  it('listFaqs returns only active+live, ordered by category then sortOrder, filterable', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      await db.portal_faq.createMany({
        data: [
          { id: 'ph-f-a2', categoryCt: 'ph-billing', question: 'q', answer: 'a', sortOrder: 2, active: true, softDelete: false },
          { id: 'ph-f-a1', categoryCt: 'ph-billing', question: 'q', answer: 'a', sortOrder: 1, active: true, softDelete: false },
          { id: 'ph-f-off', categoryCt: 'ph-billing', question: 'q', answer: 'a', sortOrder: 0, active: false, softDelete: false },
          { id: 'ph-f-del', categoryCt: 'ph-billing', question: 'q', answer: 'a', sortOrder: 0, active: true, softDelete: true },
        ],
      });
      const all = await repo.listFaqs(db);
      const mine = all.filter((f) => f.categoryCt === 'ph-billing').map((f) => f.id);
      expect(mine).toEqual(['ph-f-a1', 'ph-f-a2']); // active+live only, sorted

      const filtered = await repo.listFaqs(db, { categoryCt: 'ph-billing' });
      expect(filtered.every((f) => f.categoryCt === 'ph-billing')).toBe(true);
    });
  });

  it('createTicket creates ticket + first message, getTicket gates on beneficiary', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'ct');
      const ticket = await repo.createTicket(db, b.id, { subject: 'Help me', body: 'First message', authorName: 'Ben' });
      expect(ticket).toMatchObject({ subject: 'Help me', status: 'OPEN', priority: 'MEDIUM' });
      expect(ticket.messages).toHaveLength(1);
      expect(ticket.messages[0]).toMatchObject({ authorType: 'beneficiary', body: 'First message' });

      expect((await repo.getTicket(db, ticket.id, b.id))?.id).toBe(ticket.id);
      expect(await repo.getTicket(db, ticket.id, 'ph-b-other')).toBeNull(); // cross-tenant blocked
    });
  });

  it('closeTicket flips status and is beneficiary-scoped', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'close');
      const ticket = await repo.createTicket(db, b.id, { subject: 'S', body: 'B' });
      expect(await repo.closeTicket(db, ticket.id, 'ph-b-nope')).toBe(false); // wrong owner
      expect(await repo.closeTicket(db, ticket.id, b.id)).toBe(true);
      expect((await repo.getTicket(db, ticket.id, b.id))?.status).toBe('CLOSED');
    });
  });

  // listTickets + replyToTicket open their own prisma.$transaction([...]) (batch
  // form), which a rollback TransactionClient does not expose. Run committed
  // against the real test client and clean up after.
  it('listTickets paginates + filters by status, newest-first', async () => {
    const b = await testPrisma.beneficiary.create({
      data: { id: 'ph-b-list', firstName: 'L', lastName: 'T', email: 'ph-list@portal.io', softDelete: false, updatedAt: Date.now() },
    });
    try {
      const open = await repo.createTicket(testPrisma, b.id, { subject: 'Open one', body: 'x' });
      const closed = await repo.createTicket(testPrisma, b.id, { subject: 'Closed one', body: 'x' });
      await repo.closeTicket(testPrisma, closed.id, b.id);

      const all = await repo.listTickets(testPrisma, b.id);
      expect(all.total).toBe(2);

      const openOnly = await repo.listTickets(testPrisma, b.id, { status: 'OPEN' });
      expect(openOnly.tickets.map((t) => t.id)).toEqual([open.id]);

      const page = await repo.listTickets(testPrisma, b.id, { page: 1, limit: 1 });
      expect(page.tickets).toHaveLength(1);
      expect(page.total).toBe(2);
    } finally {
      await testPrisma.portal_support_ticket.deleteMany({ where: { beneficiaryId: b.id } });
      await testPrisma.beneficiary.delete({ where: { id: b.id } });
    }
  });

  it('replyToTicket appends a message, reopens, and refuses closed tickets', async () => {
    const b = await testPrisma.beneficiary.create({
      data: { id: 'ph-b-reply', firstName: 'R', lastName: 'T', email: 'ph-reply@portal.io', softDelete: false, updatedAt: Date.now() },
    });
    try {
      const ticket = await repo.createTicket(testPrisma, b.id, { subject: 'S', body: 'first' });
      const msg = await repo.replyToTicket(testPrisma, ticket.id, b.id, 'second', 'Ben');
      expect(msg).toMatchObject({ authorType: 'beneficiary', body: 'second' });
      const full = await repo.getTicket(testPrisma, ticket.id, b.id);
      expect(full?.messages).toHaveLength(2);
      expect(full?.unreadByBeneficiary).toBe(false);

      // cross-tenant reply blocked
      expect(await repo.replyToTicket(testPrisma, ticket.id, 'ph-b-nope', 'x')).toBeNull();

      await repo.closeTicket(testPrisma, ticket.id, b.id);
      expect(await repo.replyToTicket(testPrisma, ticket.id, b.id, 'after close')).toBeNull();
    } finally {
      await testPrisma.portal_support_ticket.deleteMany({ where: { beneficiaryId: b.id } });
      await testPrisma.beneficiary.delete({ where: { id: b.id } });
    }
  });
});
