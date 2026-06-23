-- AlterTable
ALTER TABLE "beneficiary" ADD COLUMN     "risk_level_ct" VARCHAR(50);

-- CreateTable
CREATE TABLE "measurement_scale" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "name_translations" JSONB,
    "kind" VARCHAR(20) NOT NULL,

    CONSTRAINT "measurement_scale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scale_option" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "scale_id" VARCHAR(50) NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "label" VARCHAR(150) NOT NULL,
    "label_translations" JSONB,
    "rank" DOUBLE PRECISION,
    "is_na" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL,

    CONSTRAINT "scale_option_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "indicator" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "name_translations" JSONB,
    "domain" VARCHAR(80),
    "scale_id" VARCHAR(50) NOT NULL,
    "status" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "indicator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "indicator_field_binding" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "form_definition_id" VARCHAR(50) NOT NULL,
    "field_name" VARCHAR(120) NOT NULL,
    "indicator_id" VARCHAR(50) NOT NULL,
    "scale_id" VARCHAR(50) NOT NULL,
    "value_map" JSONB,

    CONSTRAINT "indicator_field_binding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "measurement" (
    "id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(0) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "soft_delete" BOOLEAN NOT NULL DEFAULT false,
    "indicator_id" VARCHAR(50) NOT NULL,
    "beneficiary_id" VARCHAR(50) NOT NULL,
    "office_id" VARCHAR(50),
    "scale_id" VARCHAR(50) NOT NULL,
    "value_num" DOUBLE PRECISION,
    "value_code" VARCHAR(40),
    "measured_on" TIMESTAMP(0) NOT NULL,
    "source_response_id" VARCHAR(50),
    "source_assignment_id" VARCHAR(50),
    "source_field_name" VARCHAR(120) NOT NULL,
    "source_form_definition_id" VARCHAR(100),

    CONSTRAINT "measurement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "measurement_scale_code_key" ON "measurement_scale"("code");

-- CreateIndex
CREATE INDEX "scale_option_scale_id_idx" ON "scale_option"("scale_id");

-- CreateIndex
CREATE UNIQUE INDEX "scale_option_scale_id_code_key" ON "scale_option"("scale_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "indicator_code_key" ON "indicator"("code");

-- CreateIndex
CREATE INDEX "indicator_field_binding_indicator_id_idx" ON "indicator_field_binding"("indicator_id");

-- CreateIndex
CREATE INDEX "indicator_field_binding_form_definition_id_idx" ON "indicator_field_binding"("form_definition_id");

-- CreateIndex
CREATE UNIQUE INDEX "indicator_field_binding_form_definition_id_field_name_key" ON "indicator_field_binding"("form_definition_id", "field_name");

-- CreateIndex
CREATE INDEX "measurement_indicator_id_idx" ON "measurement"("indicator_id");

-- CreateIndex
CREATE INDEX "measurement_beneficiary_id_idx" ON "measurement"("beneficiary_id");

-- CreateIndex
CREATE INDEX "measurement_office_id_idx" ON "measurement"("office_id");

-- CreateIndex
CREATE INDEX "measurement_source_response_id_idx" ON "measurement"("source_response_id");

-- CreateIndex
CREATE INDEX "measurement_beneficiary_id_indicator_id_idx" ON "measurement"("beneficiary_id", "indicator_id");

-- CreateIndex
CREATE INDEX "beneficiary_risk_level_ct_idx" ON "beneficiary"("risk_level_ct");

-- AddForeignKey
ALTER TABLE "scale_option" ADD CONSTRAINT "scale_option_scale_id_fkey" FOREIGN KEY ("scale_id") REFERENCES "measurement_scale"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "indicator" ADD CONSTRAINT "indicator_scale_id_fkey" FOREIGN KEY ("scale_id") REFERENCES "measurement_scale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "indicator_field_binding" ADD CONSTRAINT "indicator_field_binding_form_definition_id_fkey" FOREIGN KEY ("form_definition_id") REFERENCES "form_definition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "indicator_field_binding" ADD CONSTRAINT "indicator_field_binding_indicator_id_fkey" FOREIGN KEY ("indicator_id") REFERENCES "indicator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "indicator_field_binding" ADD CONSTRAINT "indicator_field_binding_scale_id_fkey" FOREIGN KEY ("scale_id") REFERENCES "measurement_scale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement" ADD CONSTRAINT "measurement_indicator_id_fkey" FOREIGN KEY ("indicator_id") REFERENCES "indicator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement" ADD CONSTRAINT "measurement_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement" ADD CONSTRAINT "measurement_scale_id_fkey" FOREIGN KEY ("scale_id") REFERENCES "measurement_scale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
