-- GA10 Task 3: bug_report — persistent record of every support-bot submission.
-- `screenshot_key` / `recording_key` hold MinIO object keys; the admin route
-- mints fresh 15-minute presigned URLs on demand.
CREATE TABLE "bug_report" (
  "id"             VARCHAR(50)  NOT NULL,
  "user_id"        VARCHAR(50)  NOT NULL,
  "description"    TEXT         NOT NULL,
  "severity"       VARCHAR(20)  NOT NULL,
  "page_url"       TEXT,
  "user_agent"     TEXT,
  "answers"        JSONB        NOT NULL,
  "screenshot_key" TEXT,
  "recording_key"  TEXT,
  "recent_actions" JSONB        NOT NULL,
  "status"         VARCHAR(20)  NOT NULL DEFAULT 'open',
  "created_at"     TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"     TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "bug_report_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "bug_report_user_idx"     ON "bug_report"("user_id", "created_at" DESC);
CREATE INDEX "bug_report_status_idx"   ON "bug_report"("status");
CREATE INDEX "bug_report_severity_idx" ON "bug_report"("severity");
