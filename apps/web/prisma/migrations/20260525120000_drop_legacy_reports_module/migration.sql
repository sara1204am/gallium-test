-- Drop legacy reports module: materialized views, then tables.
-- Order respects foreign key constraints.
DROP MATERIALIZED VIEW IF EXISTS "mv_report_run_stats";
DROP TABLE IF EXISTS "report_subreport";
DROP TABLE IF EXISTS "report_execution";
DROP TABLE IF EXISTS "report_definition_h";
DROP TABLE IF EXISTS "report_template";
DROP TABLE IF EXISTS "report_definition";
