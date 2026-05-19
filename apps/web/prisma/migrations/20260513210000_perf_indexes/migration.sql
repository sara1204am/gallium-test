-- Performance indexes (2026-05-13).
-- All cover sort/filter columns hit by listing endpoints that, at Tier 2
-- volume, would degrade to sequential scans + in-memory sorts.

-- Admin user listing — `where { softDelete: false }` + optional status + sort by createdAt desc
CREATE INDEX "user_soft_delete_created_at_idx"
  ON "user" ("soft_delete", "created_at" DESC);
CREATE INDEX "user_status_idx" ON "user" ("status");

-- Beneficiary listing — default sort by createdAt desc, filter by genderCt
CREATE INDEX "beneficiary_created_at_idx" ON "beneficiary" ("created_at" DESC);
CREATE INDEX "beneficiary_gender_ct_idx" ON "beneficiary" ("gender_ct");

-- Library listing — orderBy: [{ sortOrder: asc }, { createdAt: desc }]
-- + findItemByQuickLink lookups
CREATE INDEX "library_sort_order_created_at_idx"
  ON "library" ("sort_order", "created_at" DESC);
CREATE INDEX "library_quick_link_idx" ON "library" ("quick_link");

-- Notification user feed — existing (userId, read) covers WHERE only
CREATE INDEX "notification_user_id_created_at_idx"
  ON "notification" ("user_id", "created_at" DESC);

-- Report definition listing — sort by createdAt desc with soft-delete filter
CREATE INDEX "report_definition_soft_delete_created_at_idx"
  ON "report_definition" ("soft_delete", "created_at" DESC);
