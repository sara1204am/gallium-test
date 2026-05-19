-- Materialized views for admin dashboard and performance.
-- Refreshed every 15 min by the toad-scheduler job in apps/worker.
-- CONCURRENTLY refresh requires a unique index on each view.

-- ─── mv_beneficiary_stats ─────────────────────────────────────────────────────
-- Per-office beneficiary counts. Used by /admin/dashboard summary widgets.

CREATE MATERIALIZED VIEW IF NOT EXISTS mv_beneficiary_stats AS
SELECT
  office_id,
  COUNT(*)                                                              AS total,
  COUNT(*) FILTER (WHERE status = 'active')                            AS active,
  COUNT(*) FILTER (WHERE status = 'inactive')                          AS inactive,
  COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')      AS new_last_7d
FROM beneficiary
WHERE soft_delete = false
GROUP BY office_id;

CREATE UNIQUE INDEX IF NOT EXISTS mv_beneficiary_stats_office_id_idx
  ON mv_beneficiary_stats (office_id);

-- ─── mv_office_load ───────────────────────────────────────────────────────────
-- Active beneficiary count per office. Used for load-balancing dashboards.

CREATE MATERIALIZED VIEW IF NOT EXISTS mv_office_load AS
SELECT
  o.id                                                                  AS office_id,
  o.name,
  o.code,
  COUNT(b.id) FILTER (WHERE b.soft_delete = false AND b.status = 'active') AS active_count
FROM office o
LEFT JOIN beneficiary b ON b.office_id = o.id
WHERE o.soft_delete = false
GROUP BY o.id, o.name, o.code;

CREATE UNIQUE INDEX IF NOT EXISTS mv_office_load_office_id_idx
  ON mv_office_load (office_id);

-- ─── mv_report_run_stats ──────────────────────────────────────────────────────
-- Aggregate execution stats per report template. Used by /reports-builder list.

CREATE MATERIALIZED VIEW IF NOT EXISTS mv_report_run_stats AS
SELECT
  template_id,
  COUNT(*)              AS total_runs,
  AVG(duration_ms)      AS avg_duration_ms,
  MAX(created_at)       AS last_run_at
FROM report_execution
GROUP BY template_id;

CREATE UNIQUE INDEX IF NOT EXISTS mv_report_run_stats_template_id_idx
  ON mv_report_run_stats (template_id);
