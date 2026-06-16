-- CRIT-2: audit watermark for beneficiary status transitions.
--
-- `setBeneficiaryStatus` (services/beneficiary-status.service.ts) is the
-- single chokepoint that flips a portal beneficiary between `active` /
-- `suspended` / `pending_verification` / `inactive` (or applies a soft-delete).
-- Bumping `sessionVersion` is the security-critical bit (kills every active
-- portal v2 JWT) — the two new columns below are the audit-trail companion.
--
-- `soft_deleted_at` was missing even though `soft_delete` was already a column;
-- the service set the flag but stamped no timestamp, so the trash bin was
-- effectively time-less. We add it here for consistency.
--
-- All three columns are nullable + default NULL so the change is non-breaking
-- for the millions of existing rows and for the sync service that already
-- writes to `soft_delete` without a timestamp.

-- AlterTable
ALTER TABLE "beneficiary" ADD COLUMN "soft_deleted_at" TIMESTAMP(0);

-- AlterTable
ALTER TABLE "beneficiary" ADD COLUMN "last_status_change_at" TIMESTAMP(0);

-- AlterTable
ALTER TABLE "beneficiary" ADD COLUMN "last_status_change_reason" VARCHAR(500);
