// Portal calendar service — thin wrapper over portal-calendar.repository.
// Enforces cross-tenant guards and throws typed errors.
import { NotFoundError } from '@/server/http/errors';
import {
  listEvents,
  getEvent,
  type CalendarEvent,
} from '@/server/repositories/portal-calendar.repository';
import { prisma } from '@/server/prisma';

// ── List ───────────────────────────────────────────────────────────────────

export async function listBeneficiaryEvents(
  beneficiaryId: string,
  opts: { from?: Date; to?: Date } = {},
): Promise<CalendarEvent[]> {
  return listEvents(prisma, beneficiaryId, opts);
}

// ── Get single ─────────────────────────────────────────────────────────────

export async function getBeneficiaryEvent(
  eventId: string,
  beneficiaryId: string,
): Promise<CalendarEvent> {
  const event = await getEvent(prisma, eventId, beneficiaryId);
  if (!event) throw new NotFoundError('calendar_event_not_found');
  return event;
}
