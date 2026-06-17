-- CreateTable
CREATE TABLE "donation_item" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "status" BOOLEAN NOT NULL DEFAULT true,
    "code" VARCHAR(16) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "name_translations" JSONB,
    "description" TEXT,
    "description_translations" JSONB,
    "category_ct" VARCHAR(50),
    "unit_ct" VARCHAR(50),
    "icon" VARCHAR(100),
    "color" VARCHAR(9),

    CONSTRAINT "donation_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "donation" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "donated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "created_by" VARCHAR(50),

    CONSTRAINT "donation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "donation_line" (
    "id" VARCHAR(50) NOT NULL,
    "donation_id" VARCHAR(50) NOT NULL,
    "donation_item_id" VARCHAR(50) NOT NULL,
    "quantity" DECIMAL(10,2) NOT NULL DEFAULT 1,

    CONSTRAINT "donation_line_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "donation_item_code_key" ON "donation_item"("code");

-- CreateIndex
CREATE INDEX "donation_item_code_idx" ON "donation_item"("code");

-- CreateIndex
CREATE INDEX "donation_beneficiary_id_idx" ON "donation"("beneficiary_id");

-- CreateIndex
CREATE INDEX "donation_line_donation_id_idx" ON "donation_line"("donation_id");

-- CreateIndex
CREATE INDEX "donation_line_donation_item_id_idx" ON "donation_line"("donation_item_id");

-- AddForeignKey
ALTER TABLE "donation" ADD CONSTRAINT "donation_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donation_line" ADD CONSTRAINT "donation_line_donation_id_fkey" FOREIGN KEY ("donation_id") REFERENCES "donation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donation_line" ADD CONSTRAINT "donation_line_donation_item_id_fkey" FOREIGN KEY ("donation_item_id") REFERENCES "donation_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
