// Portal help service — FAQs and support tickets.
// Cross-tenant guard: beneficiaryId always from JWT claims, never from client input.
import type { RequestContext } from '../http/context';
import { NotFoundError, ForbiddenError } from '../http/errors';
import {
  listFaqs,
  listTickets,
  getTicket,
  createTicket,
  replyToTicket,
  closeTicket,
  type FaqRow,
  type TicketRow,
  type TicketWithMessages,
} from '../repositories/portal-help.repository';

// ── DTOs ──────────────────────────────────────────────────────────────────────

export interface FaqDto {
  id: string;
  categoryCt: string | null;
  question: string;
  answer: string;
  sortOrder: number;
}

export interface TicketDto {
  id: string;
  number: number;
  subject: string;
  categoryCt: string | null;
  status: string;
  priority: string;
  unreadByBeneficiary: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MessageDto {
  id: string;
  authorType: string;
  authorName: string | null;
  body: string;
  createdAt: string;
}

export interface TicketDetailDto extends TicketDto {
  messages: MessageDto[];
}

function faqToDto(row: FaqRow): FaqDto {
  return {
    id: row.id,
    categoryCt: row.categoryCt,
    question: row.question,
    answer: row.answer,
    sortOrder: row.sortOrder,
  };
}

function ticketToDto(row: TicketRow): TicketDto {
  return {
    id: row.id,
    number: row.number,
    subject: row.subject,
    categoryCt: row.categoryCt,
    status: row.status,
    priority: row.priority,
    unreadByBeneficiary: row.unreadByBeneficiary,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function ticketWithMessagesToDto(row: TicketWithMessages): TicketDetailDto {
  return {
    ...ticketToDto(row),
    messages: row.messages.map((m) => ({
      id: m.id,
      authorType: m.authorType,
      authorName: m.authorName,
      body: m.body,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

// ── Service functions ─────────────────────────────────────────────────────────

export async function getFaqs(
  ctx: RequestContext,
  opts: { categoryCt?: string } = {},
): Promise<FaqDto[]> {
  const rows = await listFaqs(ctx.prisma, opts);
  return rows.map(faqToDto);
}

export async function getTickets(
  ctx: RequestContext,
  beneficiaryId: string,
  opts: { page?: number; limit?: number; status?: string } = {},
): Promise<{ tickets: TicketDto[]; total: number; page: number; limit: number }> {
  const page = Math.max(1, opts.page ?? 1);
  const limit = Math.min(50, Math.max(1, opts.limit ?? 20));
  const { tickets, total } = await listTickets(ctx.prisma, beneficiaryId, { ...opts, page, limit });
  return { tickets: tickets.map(ticketToDto), total, page, limit };
}

export async function getTicketDetail(
  ctx: RequestContext,
  ticketId: string,
  beneficiaryId: string,
): Promise<TicketDetailDto> {
  const ticket = await getTicket(ctx.prisma, ticketId, beneficiaryId);
  if (!ticket) throw new NotFoundError('ticket_not_found');
  return ticketWithMessagesToDto(ticket);
}

export async function submitTicket(
  ctx: RequestContext,
  beneficiaryId: string,
  input: { subject: string; categoryCt?: string; priority?: string; body: string },
): Promise<TicketDetailDto> {
  const ticket = await createTicket(ctx.prisma, beneficiaryId, {
    ...input,
    authorName: undefined, // beneficiary name looked up by staff on their side
  });
  return ticketWithMessagesToDto(ticket);
}

export async function replyTicket(
  ctx: RequestContext,
  ticketId: string,
  beneficiaryId: string,
  body: string,
): Promise<MessageDto> {
  const message = await replyToTicket(ctx.prisma, ticketId, beneficiaryId, body);
  if (!message) throw new ForbiddenError('ticket_closed_or_not_found');
  return {
    id: message.id,
    authorType: message.authorType,
    authorName: message.authorName,
    body: message.body,
    createdAt: message.createdAt.toISOString(),
  };
}

export async function closeOwnTicket(
  ctx: RequestContext,
  ticketId: string,
  beneficiaryId: string,
): Promise<void> {
  const ok = await closeTicket(ctx.prisma, ticketId, beneficiaryId);
  if (!ok) throw new NotFoundError('ticket_not_found');
}
