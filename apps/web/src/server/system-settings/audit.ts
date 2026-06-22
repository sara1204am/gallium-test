// System-settings audit trail (D7).
//
// Today `system_setting` writes leave no trace — a super_admin can change a
// token lifetime or a limit without an audit record. The global Prisma audit
// extension (`prisma-audit.ts`) deliberately does NOT cover `system_setting`:
// its writes are `upsert`s (the extension only diffs `args.data`) and its
// primary key is `key`, not `id` (the extension would log `entityId='batch'`).
// So each section writes its own audit row EXPLICITLY, here, inside the same
// `$transaction` as the upserts — the audit and the change commit atomically.
//
// Rows land in `entity_audit_log` (the before→after change log), keyed by the
// section name, with the per-key diff in `diffJson`. `entity_audit_log` is not
// itself audited, so this never recurses.
import type { Prisma, PrismaClient } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;

export interface SettingsAuditInput {
  /** Section that changed, e.g. `'themes'` — used as the audit `entityId`. */
  section: string;
  /** Actor (`claims.sub`). */
  userId: string;
  /** Prior values of the keys this write touched (omit unchanged keys). */
  before: Record<string, unknown>;
  /** New values written. */
  after: Record<string, unknown>;
}

/**
 * Write one `entity_audit_log` row describing a settings-section change. Call
 * INSIDE the section's `$transaction` so it rolls back with the upserts.
 */
export async function auditSettingChange(tx: Tx, input: SettingsAuditInput): Promise<void> {
  await tx.entity_audit_log.create({
    data: {
      model: 'system_setting',
      entityId: input.section,
      operation: 'update',
      userId: input.userId,
      diffJson: {
        section: input.section,
        before: input.before,
        after: input.after,
      } as Prisma.InputJsonValue,
    },
  });
}
