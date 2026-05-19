-- CreateTable
CREATE TABLE "user_invitation" (
    "id" VARCHAR(50) NOT NULL,
    "inviter_id" VARCHAR(50) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "token_hash" VARCHAR(255) NOT NULL,
    "role_id" VARCHAR(50),
    "office_id" VARCHAR(50),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "consumed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_invitation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_invitation_email_idx" ON "user_invitation"("email");

-- CreateIndex
CREATE INDEX "user_invitation_token_hash_idx" ON "user_invitation"("token_hash");

-- CreateIndex
CREATE INDEX "user_invitation_inviter_id_idx" ON "user_invitation"("inviter_id");
