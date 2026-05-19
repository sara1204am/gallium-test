-- AlterTable
ALTER TABLE "address_book" ADD COLUMN     "emails" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "gravatar_hash" VARCHAR(64),
ADD COLUMN     "linked_entity_id" VARCHAR(50),
ADD COLUMN     "linked_entity_type" VARCHAR(50),
ADD COLUMN     "organization" VARCHAR(200),
ADD COLUMN     "phones" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "comms_log" (
    "id" VARCHAR(50) NOT NULL,
    "contact_id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "action_type" VARCHAR(20) NOT NULL,
    "direction" VARCHAR(5) NOT NULL DEFAULT 'out',
    "subject" VARCHAR(255),
    "body" TEXT,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "comms_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "address_book_relationship" (
    "id" VARCHAR(50) NOT NULL,
    "from_id" VARCHAR(50) NOT NULL,
    "to_id" VARCHAR(50) NOT NULL,
    "relationship_type" VARCHAR(50) NOT NULL,

    CONSTRAINT "address_book_relationship_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "comms_log_contact_id_idx" ON "comms_log"("contact_id");

-- CreateIndex
CREATE INDEX "comms_log_user_id_idx" ON "comms_log"("user_id");

-- CreateIndex
CREATE INDEX "comms_log_created_at_idx" ON "comms_log"("created_at");

-- CreateIndex
CREATE INDEX "address_book_relationship_to_id_idx" ON "address_book_relationship"("to_id");

-- CreateIndex
CREATE UNIQUE INDEX "address_book_relationship_from_id_to_id_key" ON "address_book_relationship"("from_id", "to_id");

-- CreateIndex
CREATE INDEX "address_book_gravatar_hash_idx" ON "address_book"("gravatar_hash");

-- AddForeignKey
ALTER TABLE "comms_log" ADD CONSTRAINT "comms_log_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "address_book"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "address_book_relationship" ADD CONSTRAINT "address_book_relationship_from_id_fkey" FOREIGN KEY ("from_id") REFERENCES "address_book"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "address_book_relationship" ADD CONSTRAINT "address_book_relationship_to_id_fkey" FOREIGN KEY ("to_id") REFERENCES "address_book"("id") ON DELETE CASCADE ON UPDATE CASCADE;
