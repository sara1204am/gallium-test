-- CreateTable
CREATE TABLE "address_book" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" BOOLEAN NOT NULL DEFAULT true,
    "first_name" VARCHAR(50) NOT NULL,
    "last_name" VARCHAR(50) NOT NULL,
    "email" VARCHAR(100),
    "phone" VARCHAR(150),
    "address" TEXT,
    "contact_type" VARCHAR(50),
    "office_id" VARCHAR(50),
    "jobCt" VARCHAR(50),
    "notes" TEXT,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "created_by" VARCHAR(50) NOT NULL,

    CONSTRAINT "address_book_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "address_book_soft_delete_idx" ON "address_book"("soft_delete");

-- CreateIndex
CREATE INDEX "address_book_office_id_idx" ON "address_book"("office_id");

-- CreateIndex
CREATE INDEX "address_book_created_at_idx" ON "address_book"("created_at");
