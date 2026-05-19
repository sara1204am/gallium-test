// Library Upload orphan-cleanup sweep — design §8.4.
//
// Two kinds of orphan are reclaimed on a periodic interval:
//
//   1. Expired multipart sessions — a `library_upload_session` still `active`
//      past its `expiresAt`. The client never called `…/complete` or `…/abort`
//      (browser closed, network lost). The S3 multipart upload is aborted to
//      release the uploaded parts, and the session is marked `expired`.
//
//   2. Orphan draft items — a `library` row still `status='draft'` /
//      `scanStatus='PENDING'` whose presigned single-PUT never completed: the
//      object was never uploaded and confirm never ran. After a grace window
//      (well past the single-PUT presign TTL) such a draft with no object in
//      storage is soft-deleted so it stops cluttering the library list.
//
// Runs in the worker scheduler family alongside `retention` / `library-expiry`.
// The worker has no `apps/web` path alias, so this talks to Prisma directly —
// the same approach as the sibling scheduler jobs.

import { SimpleIntervalJob, Task } from 'toad-scheduler';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { abortMultipartUpload, objectExists } from '../storage';

/**
 * Grace window before an unconfirmed single-PUT draft is swept. The presigned
 * PUT TTL is 900 s; 48 h is a generous margin so a slow-but-legitimate confirm
 * is never raced. Multipart sessions carry their own `expiresAt` (24 h).
 */
const DRAFT_GRACE_MS = 48 * 60 * 60 * 1000;

async function sweepExpiredSessions(now: Date): Promise<number> {
  const expired = await prisma.library_upload_session.findMany({
    where: { status: 'active', expiresAt: { lt: now } },
    select: { id: true, libraryId: true, uploadId: true, fileKey: true },
  });
  if (expired.length === 0) return 0;

  let aborted = 0;
  for (const session of expired) {
    try {
      // Release the partial S3 multipart upload. Best-effort: a 404 just means
      // the upload was already gone — still mark the session expired.
      await abortMultipartUpload(session.fileKey, session.uploadId).catch((err) => {
        logger.warn(
          { err, sessionId: session.id, fileKey: session.fileKey },
          'orphan-sweep: AbortMultipartUpload failed (continuing)',
        );
      });
      await prisma.library_upload_session.update({
        where: { id: session.id },
        data: { status: 'expired' },
      });

      // If the owning library row never got a confirmed file, soft-delete it.
      const row = await prisma.library.findUnique({
        where: { id: session.libraryId },
        select: { status: true, scanStatus: true, softDelete: true },
      });
      if (row && !row.softDelete && row.status === 'draft' && row.scanStatus === 'PENDING') {
        const landed = await objectExists(session.fileKey).catch(() => true);
        if (!landed) {
          await prisma.library.update({
            where: { id: session.libraryId },
            data: { softDelete: true, updatedAt: Date.now() / 1000 },
          });
        }
      }
      aborted += 1;
    } catch (err) {
      logger.error({ err, sessionId: session.id }, 'orphan-sweep: failed to expire session');
    }
  }
  return aborted;
}

async function sweepOrphanDrafts(now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - DRAFT_GRACE_MS);

  // Candidate orphans: draft, never-scanned, file-backed, old enough. Multipart
  // drafts are handled by `sweepExpiredSessions`; exclude any row that still
  // has a non-completed session so the two sweeps never fight.
  const candidates = await prisma.library.findMany({
    where: {
      softDelete: false,
      status: 'draft',
      scanStatus: 'PENDING',
      fileKey: { not: null },
      createdAt: { lt: cutoff },
    },
    select: { id: true, fileKey: true },
  });
  if (candidates.length === 0) return 0;

  let removed = 0;
  for (const row of candidates) {
    if (!row.fileKey) continue;
    try {
      // Skip rows with an unfinished multipart session — those belong to the
      // session sweep, which aborts the S3 upload first.
      const activeSession = await prisma.library_upload_session.findFirst({
        where: { libraryId: row.id, status: 'active' },
        select: { id: true },
      });
      if (activeSession) continue;

      // Only remove the row if the object genuinely never landed in storage.
      // A confirmed-but-unpublished file would HEAD successfully and is kept.
      const landed = await objectExists(row.fileKey);
      if (landed) continue;

      await prisma.library.update({
        where: { id: row.id },
        data: { softDelete: true, updatedAt: Date.now() / 1000 },
      });
      removed += 1;
    } catch (err) {
      logger.error({ err, libraryId: row.id }, 'orphan-sweep: failed to remove orphan draft');
    }
  }
  return removed;
}

async function runOrphanSweep(): Promise<void> {
  const now = new Date();
  try {
    const sessions = await sweepExpiredSessions(now);
    const drafts = await sweepOrphanDrafts(now);
    if (sessions > 0 || drafts > 0) {
      logger.info(
        { expiredSessions: sessions, orphanDrafts: drafts },
        'library-orphan-sweep: reclaimed orphan upload state',
      );
    }
  } catch (err) {
    logger.error({ err }, 'library-orphan-sweep: sweep failed');
  }
}

export const libraryOrphanSweepJob = new SimpleIntervalJob(
  { hours: 6, runImmediately: false },
  new Task('library-orphan-sweep', () => void runOrphanSweep()),
);
