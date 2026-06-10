// Portal help repository — FAQs and support tickets.
// Every ticket query gates on beneficiaryId to prevent cross-tenant leakage.
import type { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

// ── Selects ────────────────────────────────────────────────────────────────

const FAQ_SELECT = {
  id: true,
  categoryCt: true,
  question: true,
  answer: true,
  questionTranslations: true,
  answerTranslations: true,
  sortOrder: true,
  active: true,
} as const;

const TICKET_SELECT = {
  id: true,
  number: true,
  subject: true,
  categoryCt: true,
  status: true,
  priority: true,
  unreadByBeneficiary: true,
  createdAt: true,
  updatedAt: true,
} as const;

const MESSAGE_SELECT = {
  id: true,
  authorType: true,
  authorName: true,
  body: true,
  createdAt: true,
} as const;

export type FaqRow = Prisma.portal_faqGetPayload<{ select: typeof FAQ_SELECT }>;
export type TicketRow = Prisma.portal_support_ticketGetPayload<{ select: typeof TICKET_SELECT }>;
export type TicketWithMessages = TicketRow & {
  messages: Prisma.portal_support_ticket_messageGetPayload<{ select: typeof MESSAGE_SELECT }>[];
};

// ── FAQs ─────────────────────────────────────────────────────────────────────

export async function listFaqs(
  db: Db,
  opts: { categoryCt?: string } = {},
): Promise<FaqRow[]> {
  const where: Prisma.portal_faqWhereInput = {
    active: true,
    softDelete: false,
    ...(opts.categoryCt ? { categoryCt: opts.categoryCt } : {}),
  };
  return (db as PrismaClient).portal_faq.findMany({
    where,
    select: FAQ_SELECT,
    orderBy: [{ categoryCt: 'asc' }, { sortOrder: 'asc' }],
  });
}

// ── Tickets ───────────────────────────────────────────────────────────────────

export async function listTickets(
  db: Db,
  beneficiaryId: string,
  opts: { page?: number; limit?: number; status?: string } = {},
): Promise<{ tickets: TicketRow[]; total: number }> {
  const page = Math.max(1, opts.page ?? 1);
  const limit = Math.min(50, Math.max(1, opts.limit ?? 20));
  const skip = (page - 1) * limit;

  const where: Prisma.portal_support_ticketWhereInput = {
    beneficiaryId,
    ...(opts.status ? { status: opts.status } : {}),
  };

  const [tickets, total] = await (db as PrismaClient).$transaction([
    (db as PrismaClient).portal_support_ticket.findMany({
      where,
      select: TICKET_SELECT,
      orderBy: { updatedAt: 'desc' },
      skip,
      take: limit,
    }),
    (db as PrismaClient).portal_support_ticket.count({ where }),
  ]);

  return { tickets, total };
}

export async function getTicket(
  db: Db,
  ticketId: string,
  beneficiaryId: string,
): Promise<TicketWithMessages | null> {
  const ticket = await (db as PrismaClient).portal_support_ticket.findFirst({
    where: { id: ticketId, beneficiaryId },
    select: {
      ...TICKET_SELECT,
      messages: {
        select: MESSAGE_SELECT,
        orderBy: { createdAt: 'asc' },
      },
    },
  });
  return ticket as TicketWithMessages | null;
}

export async function createTicket(
  db: Db,
  beneficiaryId: string,
  input: { subject: string; categoryCt?: string; priority?: string; body: string; authorName?: string },
): Promise<TicketWithMessages> {
  const ticket = await (db as PrismaClient).portal_support_ticket.create({
    data: {
      beneficiaryId,
      subject: input.subject,
      categoryCt: input.categoryCt ?? null,
      priority: input.priority ?? 'MEDIUM',
      status: 'OPEN',
      messages: {
        create: {
          authorType: 'beneficiary',
          authorId: beneficiaryId,
          authorName: input.authorName ?? null,
          body: input.body,
        },
      },
    },
    select: {
      ...TICKET_SELECT,
      messages: {
        select: MESSAGE_SELECT,
        orderBy: { createdAt: 'asc' },
      },
    },
  });
  return ticket as TicketWithMessages;
}

export async function replyToTicket(
  db: Db,
  ticketId: string,
  beneficiaryId: string,
  body: string,
  authorName?: string,
): Promise<Prisma.portal_support_ticket_messageGetPayload<{ select: typeof MESSAGE_SELECT }> | null> {
  // Guard: ticket must belong to this beneficiary.
  const ticket = await (db as PrismaClient).portal_support_ticket.findFirst({
    where: { id: ticketId, beneficiaryId },
    select: { id: true, status: true },
  });
  if (!ticket || ticket.status === 'CLOSED') return null;

  const [message] = await (db as PrismaClient).$transaction([
    (db as PrismaClient).portal_support_ticket_message.create({
      data: {
        ticketId,
        authorType: 'beneficiary',
        authorId: beneficiaryId,
        authorName: authorName ?? null,
        body,
      },
      select: MESSAGE_SELECT,
    }),
    (db as PrismaClient).portal_support_ticket.update({
      where: { id: ticketId },
      data: { status: 'OPEN', unreadByBeneficiary: false },
    }),
  ]);
  return message;
}

export async function closeTicket(
  db: Db,
  ticketId: string,
  beneficiaryId: string,
): Promise<boolean> {
  const ticket = await (db as PrismaClient).portal_support_ticket.findFirst({
    where: { id: ticketId, beneficiaryId },
    select: { id: true },
  });
  if (!ticket) return false;

  await (db as PrismaClient).portal_support_ticket.update({
    where: { id: ticketId },
    data: { status: 'CLOSED' },
  });
  return true;
}
