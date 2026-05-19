-- Tier-3 sync engine prep (OPEN_DECISIONS §3.1): optimistic-lock version counter.
-- Incremented on every write; used by the 3-way merge algorithm at cutover.
ALTER TABLE "beneficiary"      ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "address_book"     ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "library_progress" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;
