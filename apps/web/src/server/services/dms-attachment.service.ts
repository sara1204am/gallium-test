// REG-004 — dms upload reconciliation.
//
// A `dms` row created via sync starts in `parseStatus='PENDING_UPLOAD'`: the
// metadata is committed but the file bytes are uploaded out-of-band by the
// client's upload worker (F5) straight to MinIO. This reconciliation pass scans
// pending rows, checks whether the object now exists in object storage, and
// flips the row to `UPLOADED`. It is idempotent and safe to run on a schedule
// (e.g. a BullMQ repeatable job) or on demand.
import type { RequestContext } from '../http/context';
import { storage } from '../storage/storage';
import { DMS_PENDING_UPLOAD, DMS_UPLOADED } from './sync-dms.service';

export interface ReconcileOptions {
  /** Only reconcile rows created within the last N minutes (default 60). */
  withinMinutes?: number;
  /** Max rows to process per pass. */
  limit?: number;
}

export interface ReconcileResult {
  scanned: number;
  uploaded: number;
  stillPending: number;
}

/**
 * Reconcile `PENDING_UPLOAD` dms rows against object storage. For each pending
 * row whose `filePath` now exists in MinIO, transition `parseStatus` to
 * `UPLOADED` (and queue downstream parsing via the normal `PENDING` flow).
 */
export async function reconcilePendingDmsUploads(
  ctx: RequestContext,
  opts: ReconcileOptions = {},
): Promise<ReconcileResult> {
  const withinMinutes = opts.withinMinutes ?? 60;
  const limit = opts.limit ?? 200;
  const cutoff = new Date(Date.now() - withinMinutes * 60_000);

  const pending = await ctx.prisma.dms.findMany({
    where: {
      parseStatus: DMS_PENDING_UPLOAD,
      softDelete: false,
      createdAt: { gte: cutoff },
    },
    select: { id: true, filePath: true },
    take: limit,
  });

  let uploaded = 0;
  for (const row of pending) {
    if (!row.filePath) continue;
    const exists = await storage.exists(row.filePath).catch((e) => {
      ctx.logger.warn({ dmsId: row.id, err: String(e) }, 'dms reconcile: storage.exists failed');
      return false;
    });
    if (!exists) continue;
    await ctx.prisma.dms.update({
      where: { id: row.id },
      // UPLOADED → bytes confirmed present; downstream parsing picks it up via
      // the existing PENDING scan_status pipeline.
      data: { parseStatus: DMS_UPLOADED, scanStatus: 'PENDING' },
    });
    uploaded += 1;
  }

  return {
    scanned: pending.length,
    uploaded,
    stillPending: pending.length - uploaded,
  };
}
