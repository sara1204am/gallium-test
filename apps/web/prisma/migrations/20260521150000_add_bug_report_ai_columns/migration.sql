-- GA10 Bug Reporter AI: dedupe + priority columns on bug_report.
-- The `vector` extension is already enabled by the
-- `20260514100000_add_pgvector_semantic_search` migration; no need to recreate.

ALTER TABLE "bug_report"
  ADD COLUMN "priority"     VARCHAR(20) DEFAULT 'medium',
  ADD COLUMN "duplicate_of" VARCHAR(50),
  ADD COLUMN "embedding"    vector(1536);

ALTER TABLE "bug_report"
  ADD CONSTRAINT "bug_report_duplicate_of_fkey"
  FOREIGN KEY ("duplicate_of") REFERENCES "bug_report"("id")
  ON DELETE SET NULL ON UPDATE NO ACTION;

CREATE INDEX "bug_report_duplicate_of_idx" ON "bug_report"("duplicate_of");
CREATE INDEX "bug_report_priority_idx"     ON "bug_report"("priority");

-- HNSW cosine index for similarity search. Same operator class as
-- `search_index_embedding_hnsw_idx` so the worker job's `<=>` queries are
-- planner-efficient.
CREATE INDEX "bug_report_embedding_hnsw_idx"
  ON "bug_report" USING hnsw ("embedding" vector_cosine_ops);
