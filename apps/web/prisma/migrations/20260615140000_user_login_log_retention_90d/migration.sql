-- MIN-3: user_login_log retention policy.
--
-- The user_login_log table was previously unbounded — every login,
-- logout, failed-attempt, MFA step, and password-reset activity wrote
-- a row that lived forever. This seeds a default 90-day retention
-- policy so the worker retention scheduler (apps/worker/src/scheduler/
-- retention.ts) prunes rows older than 90 days on its daily run.
--
-- 90 days is chosen to comfortably cover a typical fraud-investigation
-- window (most regulator + customer-facing forensics questions arrive
-- within 60 days of the event) while keeping the table size bounded.
-- Tunable per deployment via the existing /admin/retention UI.
--
-- Idempotent: skips the insert if a policy for `user_login_log`
-- already exists. The model has no UNIQUE(model) constraint by design
-- (admins may want to run multiple policies per model), so the guard
-- is a WHERE NOT EXISTS subquery.

INSERT INTO "retention_policy"
  ("id", "model", "label", "days", "action", "enabled", "created_by", "created_at", "updated_at")
SELECT
  'rp_user_login_log_90d',
  'user_login_log',
  'User login log (90 days)',
  90,
  'delete',
  true,
  'system',
  NOW(),
  EXTRACT(EPOCH FROM NOW()) * 1000
WHERE NOT EXISTS (
  SELECT 1 FROM "retention_policy" WHERE "model" = 'user_login_log'
);
