-- AI cost tracking (COST_BUDGETS.md §Tier 2, G01–G05 locked 2026-05-11).

-- 1. office_id on ai_prompt_log (enables per-tenant aggregation)
ALTER TABLE "ai_prompt_log"
  ADD COLUMN "office_id" VARCHAR(50);

CREATE INDEX "ai_prompt_log_office_created_idx"
  ON "ai_prompt_log"("office_id", "created_at" DESC);

-- 2. Monthly AI budget cap per office (default $50.00 USD)
ALTER TABLE "office"
  ADD COLUMN "ai_monthly_limit_usd" DOUBLE PRECISION NOT NULL DEFAULT 50.0;

-- 3. ai_spend_monthly materialised view
--    Aggregates ai_prompt_log by office + calendar month.
--    Cost approximation: gpt-4o-mini rates as of 2026-05 ($0.15/1M input, $0.60/1M output).
--    Update the multipliers when the model roster changes.
--    Unique index on (office_id, month) enables REFRESH MATERIALIZED VIEW CONCURRENTLY.
CREATE MATERIALIZED VIEW IF NOT EXISTS ai_spend_monthly AS
SELECT
  office_id,
  date_trunc('month', created_at)                     AS month,
  SUM(input_tokens)                                   AS input_tokens,
  SUM(output_tokens)                                  AS output_tokens,
  COUNT(*)                                            AS calls,
  ROUND(
    (SUM(input_tokens)  * 0.00015 / 1000.0)
  + (SUM(output_tokens) * 0.00060 / 1000.0)
  , 4)                                                AS usd_estimate
FROM   ai_prompt_log
WHERE  office_id IS NOT NULL
GROUP  BY office_id, date_trunc('month', created_at);

CREATE UNIQUE INDEX "ai_spend_monthly_office_month_idx"
  ON ai_spend_monthly(office_id, month);
