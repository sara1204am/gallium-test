-- Migration: widen generated_report.requested_by from VARCHAR(50) to VARCHAR(100)
-- Reason: subscription job writes "subscription:<subscriptionId>" which can exceed 50 chars
-- (e.g. "subscription:seed-repsub-weekly-roster-000000000000000" = 53 chars)

ALTER TABLE "generated_report" ALTER COLUMN "requested_by" TYPE VARCHAR(100);
