-- Prevent duplicate consent acceptances for the same user+version.
-- Uses a DELETE-duplicates step before adding the constraint so existing
-- data is safe (keeps the earliest row per user/version pair).
DELETE FROM staff_consent_agreement a
USING staff_consent_agreement b
WHERE a.accepted_at > b.accepted_at
  AND a.user_id = b.user_id
  AND a.version = b.version;

-- CreateIndex
CREATE UNIQUE INDEX "staff_consent_agreement_user_id_version_key"
  ON "staff_consent_agreement"("user_id", "version");
