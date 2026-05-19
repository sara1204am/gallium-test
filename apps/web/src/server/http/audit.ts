// Audit log helper. Writes a row to `audit_access_log` and never throws —
// audit failures must not break user-facing flows (esp. recovery). Callers
// pass a structured `logType` like 'passkey.recovery.use.success' so logs
// stay greppable.
import type { Prisma } from '@prisma/client';
import type { RequestContext } from './context';

export interface AuditEntry {
  logType: string;
  // Real user id (FK to `user.id`) or the literal `'anonymous'` for events
  // where there is no resolved user (failed recovery attempts, unknown
  // email). We log anonymous entries to the request logger only — writing
  // them to `audit_access_log` would violate its FK to `user`. A separate
  // `recovery_attempt_log` table (Tier 2) will capture anonymous events.
  userId: string | 'anonymous';
  ip: string;
  searchCriteria?: Prisma.InputJsonValue;
  resultCount?: number;
}

export async function writeAudit(ctx: RequestContext, entry: AuditEntry): Promise<void> {
  if (entry.userId === 'anonymous') {
    ctx.logger.info(
      { logType: entry.logType, ip: entry.ip, criteria: entry.searchCriteria },
      'audit (anonymous; not persisted)',
    );
    return;
  }
  try {
    await ctx.prisma.audit_access_log.create({
      data: {
        adminUserId: entry.userId,
        logType: entry.logType,
        ipAddress: entry.ip,
        searchCriteria: entry.searchCriteria ?? {},
        resultCount: entry.resultCount ?? 0,
      },
    });
  } catch (err) {
    ctx.logger.warn({ err, logType: entry.logType }, 'audit: write failed (continuing)');
  }
}
