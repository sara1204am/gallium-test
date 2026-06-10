// Alert data access. Pure functions taking a PrismaClient (or tx) first.
// Returns Prisma types; DTO mapping happens in alert.service.ts.
import type { Prisma, PrismaClient } from '@prisma/client';
import type { AlertListQueryDto } from '../http/schemas/alert';

type Db = PrismaClient | Prisma.TransactionClient;

const CREATED_BY_SELECT = {
  select: { id: true, firstName: true, lastName: true, email: true },
} as const;

const RECIPIENTS_SELECT = {
  select: { recipientType: true, recipientId: true },
} as const;

// List rows: alert + recipients + creator names. Read receipts are intentionally
// NOT loaded here (detail-only) to keep the list query cheap.
const LIST_SELECT = {
  id: true,
  createdAt: true,
  userId: true,
  title: true,
  content: true,
  type: true,
  priority: true,
  scheduledAt: true,
  sent: true,
  softDelete: true,
  createdBy: CREATED_BY_SELECT,
  recipients: RECIPIENTS_SELECT,
} as const;

// Detail adds the fan-out / read-receipt rows with each user's names.
const DETAIL_SELECT = {
  ...LIST_SELECT,
  alertUsers: {
    select: {
      userId: true,
      readAt: true,
      user: { select: { firstName: true, lastName: true, email: true } },
    },
    orderBy: { createdAt: 'asc' },
  },
} as const;

export type AlertListRow = Prisma.alertGetPayload<{ select: typeof LIST_SELECT }>;
export type AlertDetailRow = Prisma.alertGetPayload<{ select: typeof DETAIL_SELECT }>;

export interface ListAlertsResult {
  rows: AlertListRow[];
  nextCursor: string | null;
}

function buildWhere(f: AlertListQueryDto): Prisma.alertWhereInput {
  const where: Prisma.alertWhereInput = { softDelete: false };
  if (f.type) where.type = f.type;
  if (f.priority) where.priority = f.priority;
  if (f.sent === 'true') where.sent = true;
  if (f.sent === 'false') where.sent = false;
  if (f.search) {
    where.OR = [
      { title: { contains: f.search, mode: 'insensitive' } },
      { content: { contains: f.search, mode: 'insensitive' } },
    ];
  }
  return where;
}

// Cursor pagination on id, newest first. Fetches limit+1 to detect more.
export async function listAlerts(db: Db, f: AlertListQueryDto): Promise<ListAlertsResult> {
  const take = f.limit + 1;
  const rows = await db.alert.findMany({
    where: buildWhere(f),
    select: LIST_SELECT,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take,
    ...(f.cursor ? { cursor: { id: f.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > f.limit;
  const page = hasMore ? rows.slice(0, f.limit) : rows;
  return { rows: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
}

export function findAlertById(db: Db, id: string): Promise<AlertDetailRow | null> {
  return db.alert.findFirst({ where: { id, softDelete: false }, select: DETAIL_SELECT });
}

export interface CreateAlertInput {
  id: string;
  userId: string;
  title: string;
  content: string;
  type: number;
  priority: number;
  scheduledAt: Date | null;
  entityModel?: string | null;
  entityId?: string | null;
  recipients: Array<{ recipientType: string; recipientId: string | null }>;
}

export async function createAlert(db: Db, input: CreateAlertInput): Promise<AlertDetailRow> {
  return db.alert.create({
    data: {
      id: input.id,
      userId: input.userId,
      title: input.title,
      content: input.content,
      type: input.type,
      priority: input.priority,
      scheduledAt: input.scheduledAt,
      entityModel: input.entityModel ?? null,
      entityId: input.entityId ?? null,
      sent: false,
      softDelete: false,
      recipients: { create: input.recipients },
    },
    select: DETAIL_SELECT,
  });
}

export interface UpdateAlertInput {
  title?: string;
  content?: string;
  type?: number;
  priority?: number;
  scheduledAt?: Date | null;
  recipients?: Array<{ recipientType: string; recipientId: string | null }>;
}

// Updates scalar fields and, when `recipients` is supplied, replaces the set.
export async function updateAlert(db: Db, id: string, input: UpdateAlertInput): Promise<AlertDetailRow> {
  const data: Prisma.alertUpdateInput = {};
  if (input.title !== undefined) data.title = input.title;
  if (input.content !== undefined) data.content = input.content;
  if (input.type !== undefined) data.type = input.type;
  if (input.priority !== undefined) data.priority = input.priority;
  if (input.scheduledAt !== undefined) data.scheduledAt = input.scheduledAt;
  if (input.recipients !== undefined) {
    data.recipients = { deleteMany: {}, create: input.recipients };
  }
  return db.alert.update({ where: { id }, data, select: DETAIL_SELECT });
}

export async function softDeleteAlert(db: Db, id: string): Promise<number> {
  const r = await db.alert.updateMany({ where: { id, softDelete: false }, data: { softDelete: true } });
  return r.count;
}

export async function softDeleteAlerts(db: Db, ids: string[]): Promise<number> {
  const r = await db.alert.updateMany({ where: { id: { in: ids }, softDelete: false }, data: { softDelete: true } });
  return r.count;
}

// Atomic send-claim: flips sent false→true in one statement. Returns rows
// affected (1 = this caller won the claim, 0 = already sent / missing / deleted).
export async function tryMarkAlertSent(db: Db, id: string): Promise<number> {
  const r = await db.alert.updateMany({ where: { id, sent: false, softDelete: false }, data: { sent: true } });
  return r.count;
}

export async function upsertAlertUser(db: Db, alertId: string, userId: string, readAt: Date | null = null): Promise<void> {
  await db.alert_user.upsert({
    where: { alertId_userId: { alertId, userId } },
    update: {},
    create: { alertId, userId, readAt },
  });
}

// Mark read for one user (upsert so a read receipt exists even pre-fan-out).
export async function markAlertRead(db: Db, alertId: string, userId: string): Promise<void> {
  await db.alert_user.upsert({
    where: { alertId_userId: { alertId, userId } },
    update: { readAt: new Date() },
    create: { alertId, userId, readAt: new Date() },
  });
}

export async function markAlertsRead(db: Db, alertIds: string[], userId: string): Promise<void> {
  const now = new Date();
  for (const alertId of alertIds) {
    await db.alert_user.upsert({
      where: { alertId_userId: { alertId, userId } },
      update: { readAt: now },
      create: { alertId, userId, readAt: now },
    });
  }
}

export function listAlertTemplates(db: Db) {
  return db.alert_template.findMany({
    orderBy: { name: 'asc' },
    select: { id: true, name: true, title: true, content: true, type: true, priority: true },
  });
}

// ─── Recipient resolution (for send fan-out) ─────────────────────────────────
// Each returns active, non-deleted user ids. The service dedupes the union.

export async function getAllActiveUserIds(db: Db): Promise<string[]> {
  const rows = await db.user.findMany({ where: { status: 'active', softDelete: false }, select: { id: true } });
  return rows.map((r) => r.id);
}

export async function getUserIdsForRoles(db: Db, roleIds: string[]): Promise<string[]> {
  if (roleIds.length === 0) return [];
  const rows = await db.role_mapping.findMany({
    where: { roleId: { in: roleIds }, status: true, softDelete: false, user: { status: 'active', softDelete: false } },
    select: { userId: true },
  });
  return rows.map((r) => r.userId).filter((id): id is string => !!id);
}

export async function getUserIdsForOffices(db: Db, officeIds: string[]): Promise<string[]> {
  if (officeIds.length === 0) return [];
  const rows = await db.user_office.findMany({
    where: { officeId: { in: officeIds }, status: true, softDelete: false, user: { status: 'active', softDelete: false } },
    select: { userId: true },
  });
  return rows.map((r) => r.userId).filter((id): id is string => !!id);
}

export async function getActiveUserIds(db: Db, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db.user.findMany({
    where: { id: { in: ids }, status: 'active', softDelete: false },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

export interface FanoutUser {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
}

export async function getUsersByIds(db: Db, ids: string[]): Promise<FanoutUser[]> {
  if (ids.length === 0) return [];
  return db.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, email: true, firstName: true, lastName: true },
  });
}
