-- CreateTable
CREATE TABLE "internal_message" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "from_user_id" VARCHAR(50) NOT NULL,
    "to_user_id" VARCHAR(50) NOT NULL,
    "subject" VARCHAR(200) NOT NULL,
    "body" TEXT NOT NULL,
    "read_at" TIMESTAMP(0),
    "favorite" BOOLEAN NOT NULL DEFAULT false,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "internal_message_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "internal_message_to_user_id_archived_read_at_idx" ON "internal_message"("to_user_id", "archived", "read_at");

-- CreateIndex
CREATE INDEX "internal_message_from_user_id_idx" ON "internal_message"("from_user_id");

-- AddForeignKey
ALTER TABLE "internal_message" ADD CONSTRAINT "internal_message_from_user_id_fkey" FOREIGN KEY ("from_user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "internal_message" ADD CONSTRAINT "internal_message_to_user_id_fkey" FOREIGN KEY ("to_user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
