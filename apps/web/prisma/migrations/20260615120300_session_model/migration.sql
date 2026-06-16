-- AUTH-005: aggregate "session" row keyed by refresh-token familyId.
--
-- One row per active session (= one refresh-token rotation family for staff,
-- or one login for the stateless portal which gets a server-side familyId).
-- `familyId` is the 1:1 join key against `refresh_token.familyId` for staff;
-- portal flows mint a fresh familyId at login and carry it in the JWT so the
-- session can be revoked on logout.
--
-- `userId` / `beneficiaryId` are nullable + ON DELETE SET NULL so the row
-- survives the user/beneficiary being purged (forensic trail for the admin
-- "Active sessions" viewer; ties to the SECURITYLOG retention policy).
--
-- `ipHash` is a SHA-256 hex truncated to 64 chars (matches refresh_token),
-- `userAgent` is capped at 500 chars to match the underlying table.
--
-- The `session_kind_last_seen_at_idx` composite supports the admin listing
-- default sort (kind, then most recently active first).

-- CreateEnum
CREATE TYPE "SessionKind" AS ENUM ('STAFF', 'PORTAL');

-- CreateTable
CREATE TABLE "session" (
    "id" TEXT NOT NULL,
    "family_id" TEXT NOT NULL,
    "user_id" TEXT,
    "beneficiary_id" TEXT,
    "kind" "SessionKind" NOT NULL,
    "user_agent" TEXT,
    "ip_hash" TEXT,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(0) NOT NULL,
    "revoked_at" TIMESTAMP(0),
    "revoked_reason" TEXT,
    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "session_family_id_key" ON "session"("family_id");
CREATE INDEX "session_user_id_idx" ON "session"("user_id");
CREATE INDEX "session_beneficiary_id_idx" ON "session"("beneficiary_id");
CREATE INDEX "session_kind_last_seen_at_idx" ON "session"("kind", "last_seen_at");
CREATE INDEX "session_revoked_at_idx" ON "session"("revoked_at");

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE SET NULL;
ALTER TABLE "session" ADD CONSTRAINT "session_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiary"("id") ON DELETE SET NULL;
