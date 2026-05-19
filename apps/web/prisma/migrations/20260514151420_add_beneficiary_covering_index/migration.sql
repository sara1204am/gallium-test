-- CreateIndex
CREATE INDEX "beneficiary_office_created_at_idx" ON "beneficiary"("office_id", "created_at" DESC);
