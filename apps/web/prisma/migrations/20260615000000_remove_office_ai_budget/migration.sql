-- Remove the per-office AI budget system.
--
-- Drops the per-office monthly spend aggregate view and the office budget
-- column. The raw ai_prompt_log table (including its office_id column) is KEPT
-- intentionally — it still powers the cost spike detector
-- (apps/worker/src/scheduler/ai-spike-detect.ts) and the import AI-usage
-- analytics (api/admin/import/ai-usage). Only the per-office budget enforcement
-- and its UI surfaces are removed.

DROP MATERIALIZED VIEW IF EXISTS ai_spend_monthly;

ALTER TABLE "office" DROP COLUMN IF EXISTS "ai_monthly_limit_usd";
