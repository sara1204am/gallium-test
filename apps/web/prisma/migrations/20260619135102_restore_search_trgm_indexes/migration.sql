-- CreateIndex
CREATE INDEX "beneficiary_first_name_trgm_idx" ON "beneficiary" USING GIN ("first_name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "beneficiary_last_name_trgm_idx" ON "beneficiary" USING GIN ("last_name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "beneficiary_email_trgm_idx" ON "beneficiary" USING GIN ("email" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "beneficiary_username_trgm_idx" ON "beneficiary" USING GIN ("username" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "dms_name_trgm_idx" ON "dms" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "form_definition_name_trgm_idx" ON "form_definition" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "form_definition_slug_trgm_idx" ON "form_definition" USING GIN ("slug" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "office_name_trgm_idx" ON "office" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "office_code_trgm_idx" ON "office" USING GIN ("code" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "report_template_v2_name_trgm_idx" ON "report_template_v2" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "report_template_v2_slug_trgm_idx" ON "report_template_v2" USING GIN ("slug" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "user_email_trgm_idx" ON "user" USING GIN ("email" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "user_first_name_trgm_idx" ON "user" USING GIN ("first_name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "user_last_name_trgm_idx" ON "user" USING GIN ("last_name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "user_username_trgm_idx" ON "user" USING GIN ("username" gin_trgm_ops);
