-- AlterTable
ALTER TABLE "address_book" ADD COLUMN     "accessibility_notes" TEXT,
ADD COLUMN     "ai_score" DOUBLE PRECISION,
ADD COLUMN     "consent_date" TIMESTAMP(0),
ADD COLUMN     "consent_given" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "embedding" vector(1536),
ADD COLUMN     "enriched_json" JSONB,
ADD COLUMN     "follow_up_at" TIMESTAMP(0),
ADD COLUMN     "language_pref" VARCHAR(50),
ADD COLUMN     "last_contacted_at" TIMESTAMP(0),
ADD COLUMN     "merged_into_id" VARCHAR(50),
ADD COLUMN     "tags" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "updated_by" VARCHAR(50);

-- CreateTable
CREATE TABLE "address_book_saved_search" (
    "id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "office_id" VARCHAR(50),
    "name" VARCHAR(100) NOT NULL,
    "filters" JSONB NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "address_book_saved_search_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "address_book_saved_search_user_id_idx" ON "address_book_saved_search"("user_id");

-- CreateIndex
CREATE INDEX "address_book_saved_search_office_id_idx" ON "address_book_saved_search"("office_id");

-- CreateIndex
CREATE INDEX "address_book_ai_score_idx" ON "address_book"("ai_score");

-- CreateIndex
CREATE INDEX "address_book_follow_up_at_idx" ON "address_book"("follow_up_at");

-- CreateIndex
CREATE INDEX "address_book_consent_given_idx" ON "address_book"("consent_given");
