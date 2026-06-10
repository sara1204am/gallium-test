// Portal calendar repository — pure functions over portal_calendar_event.
// Every query gates on beneficiaryId to prevent cross-tenant leakage.
import type { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

// ── Selects ────────────────────────────────────────────────────────────────

const EVENT_SELECT = {
  id: true,
  title: true,
  type: true,
  source: true,
  startsAt: true,
  endsAt: true,
  location: true,
  description: true,
  createdAt: true,
} as const;

export type CalendarEvent = Prisma.portal_calendar_eventGetPayload<{
  select: typeof EVENT_SELECT;
}>;

// ── Queries ────────────────────────────────────────────────────────────────

export async function listEvents(
  db: Db,
  beneficiaryId: string,
  opts: { from?: Date; to?: Date } = {},
): Promise<CalendarEvent[]> {
  const where: Prisma.portal_calendar_eventWhereInput = {
    beneficiaryId,
    softDelete: false,
    ...(opts.from || opts.to
      ? {
          startsAt: {
            ...(opts.from ? { gte: opts.from } : {}),
            ...(opts.to ? { lte: opts.to } : {}),
          },
        }
      : {}),
  };

  return (db as PrismaClient).portal_calendar_event.findMany({
    where,
    select: EVENT_SELECT,
    orderBy: { startsAt: 'asc' },
  });
}

export async function getEvent(
  db: Db,
  eventId: string,
  beneficiaryId: string,
): Promise<CalendarEvent | null> {
  return (db as PrismaClient).portal_calendar_event.findFirst({
    where: { id: eventId, beneficiaryId, softDelete: false },
    select: EVENT_SELECT,
  });
}
