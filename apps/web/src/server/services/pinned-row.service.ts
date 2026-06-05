/**
 * Pinned Row service — thin delegation so route handlers do not import the
 * repository directly (server-layer.md). Spec B FN2.
 */

import type { RequestContext } from '../http/context';
import {
  countPinnedRows,
  listPinnedRows,
  pinRow,
  reorderPinnedRows,
  unpinRow,
} from '../repositories/pinned-row.repository';

export type { PinnedRowRow } from '../repositories/pinned-row.repository';

export async function listPinnedRowsService(ctx: RequestContext, userId: string, moduleId: string) {
  return listPinnedRows(ctx.prisma, userId, moduleId);
}

export async function pinRowService(
  ctx: RequestContext,
  input: { userId: string; moduleId: string; rowId: string; position?: number },
) {
  return pinRow(ctx.prisma, input);
}

export async function unpinRowService(
  ctx: RequestContext,
  userId: string,
  moduleId: string,
  rowId: string,
): Promise<void> {
  await unpinRow(ctx.prisma, userId, moduleId, rowId);
}

export async function reorderPinnedRowsService(
  ctx: RequestContext,
  userId: string,
  moduleId: string,
  orderedRowIds: string[],
): Promise<void> {
  await reorderPinnedRows(ctx.prisma, userId, moduleId, orderedRowIds);
}

export async function countPinnedRowsService(ctx: RequestContext, userId: string, moduleId: string) {
  return countPinnedRows(ctx.prisma, userId, moduleId);
}
