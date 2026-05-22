-- Free-form tags on dms documents. Postgres text[] keeps queries simple
-- (no join table needed) while supporting GIN-indexed lookups if we ever
-- need fast tag filtering.
ALTER TABLE "dms" ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT '{}';
