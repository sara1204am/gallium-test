import type { Prisma, PrismaClient } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;
const nowEpoch = () => Math.floor(Date.now() / 1000);

export interface LinkDef {
  delegate: 'center_service' | 'service_activity' | 'office_center';
  parentKey: 'centerId' | 'serviceId';
  childKey: 'serviceId' | 'activityId' | 'officeId';
}

export interface LinkRow {
  id: string;
  softDelete: boolean;
  status: boolean;
  sortOrder: number;
  [k: string]: unknown;
}

// AI: any allowed because the Prisma delegate name is resolved dynamically across
// 3 structurally-identical join tables (center_service / service_activity / office_center).
function delegate(tx: Tx, def: LinkDef): any {
  return (tx as unknown as Record<string, unknown>)[def.delegate];
}

export function findExisting(
  tx: Tx,
  def: LinkDef,
  parentId: string,
  childId: string,
): Promise<LinkRow | null> {
  return delegate(tx, def).findFirst({
    where: { [def.parentKey]: parentId, [def.childKey]: childId },
  });
}

export async function nextSortOrder(tx: Tx, def: LinkDef, parentId: string): Promise<number> {
  const agg = await delegate(tx, def).aggregate({
    where: { [def.parentKey]: parentId },
    _max: { sortOrder: true },
  });
  return (agg._max?.sortOrder ?? -1) + 1;
}

export function reactivate(tx: Tx, def: LinkDef, id: string): Promise<LinkRow> {
  return delegate(tx, def).update({
    where: { id },
    data: { softDelete: false, status: true, updatedAt: nowEpoch() },
  });
}

export function createLink(
  tx: Tx,
  def: LinkDef,
  parentId: string,
  childId: string,
  sortOrder: number,
): Promise<LinkRow> {
  return delegate(tx, def).create({
    data: { [def.parentKey]: parentId, [def.childKey]: childId, sortOrder, status: true, softDelete: false },
  });
}

export function findByParent(tx: Tx, def: LinkDef, parentId: string): Promise<LinkRow[]> {
  return delegate(tx, def).findMany({
    where: { [def.parentKey]: parentId, softDelete: false },
    orderBy: { sortOrder: 'asc' },
  });
}

export function toggle(tx: Tx, def: LinkDef, id: string, enabled: boolean): Promise<LinkRow> {
  return delegate(tx, def).update({
    where: { id },
    data: { softDelete: !enabled, status: enabled, updatedAt: nowEpoch() },
  });
}

export function reorder(
  tx: Tx,
  def: LinkDef,
  items: Array<{ id: string; sortOrder: number }>,
): Promise<unknown> {
  const d = delegate(tx, def);
  return (tx as PrismaClient).$transaction(
    items.map((it) => d.update({ where: { id: it.id }, data: { sortOrder: it.sortOrder, updatedAt: nowEpoch() } })),
  );
}
