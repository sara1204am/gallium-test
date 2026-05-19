-- CreateTable
CREATE TABLE "form_definition" (
    "id" VARCHAR(50) NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "fields" JSONB NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "soft_delete" BOOLEAN DEFAULT false,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,

    CONSTRAINT "form_definition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_response" (
    "id" VARCHAR(50) NOT NULL,
    "form_definition_id" VARCHAR(50) NOT NULL,
    "user_id" VARCHAR(50) NOT NULL,
    "values" JSONB NOT NULL,
    "submitted_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_address" VARCHAR(45),

    CONSTRAINT "form_response_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "form_definition_slug_key" ON "form_definition"("slug");

-- CreateIndex
CREATE INDEX "form_definition_status_idx" ON "form_definition"("status");

-- CreateIndex
CREATE INDEX "form_response_form_submitted_idx" ON "form_response"("form_definition_id", "submitted_at");

-- CreateIndex
CREATE INDEX "form_response_user_idx" ON "form_response"("user_id");

-- AddForeignKey
ALTER TABLE "form_response" ADD CONSTRAINT "form_response_form_definition_id_fkey" FOREIGN KEY ("form_definition_id") REFERENCES "form_definition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_response" ADD CONSTRAINT "form_response_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
