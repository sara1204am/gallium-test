-- CreateTable
CREATE TABLE "library_favorite" (
    "id" TEXT NOT NULL,
    "library_id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "library_favorite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "library_favorite_user_id_idx" ON "library_favorite"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "library_favorite_library_id_user_id_key" ON "library_favorite"("library_id", "user_id");

-- AddForeignKey
ALTER TABLE "library_favorite" ADD CONSTRAINT "library_favorite_library_id_fkey" FOREIGN KEY ("library_id") REFERENCES "library"("id") ON DELETE CASCADE ON UPDATE CASCADE;
