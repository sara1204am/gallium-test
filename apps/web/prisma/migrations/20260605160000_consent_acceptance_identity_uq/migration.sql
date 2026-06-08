-- REG-005 — legal-critical idempotency for offline consent acceptance.
--
-- Two clients accepting the same consent (same subject + model + agreement
-- version) while offline must collapse to a single row on the server; the
-- duplicate sync op is then dropped with reason `already_applied`. The natural
-- acceptance identity is (subject_id, model, agreement_id, translation_id) —
-- translation_id pins the agreement version/locale that was shown and accepted.
--
-- Defensive de-duplication BEFORE adding the constraint: collapse any pre-existing
-- duplicates (keep the earliest acceptance per identity tuple) so the unique
-- index can be created on legacy data.
DELETE FROM "subject_consent_acceptance" a
USING "subject_consent_acceptance" b
WHERE a."subject_id" = b."subject_id"
  AND a."model" = b."model"
  AND a."agreement_id" = b."agreement_id"
  AND a."translation_id" = b."translation_id"
  AND a."accepted_at" > b."accepted_at";

-- Edge case: identical accepted_at within a tuple — keep the lowest id.
DELETE FROM "subject_consent_acceptance" a
USING "subject_consent_acceptance" b
WHERE a."subject_id" = b."subject_id"
  AND a."model" = b."model"
  AND a."agreement_id" = b."agreement_id"
  AND a."translation_id" = b."translation_id"
  AND a."accepted_at" = b."accepted_at"
  AND a."id" > b."id";

CREATE UNIQUE INDEX "subject_consent_acceptance_identity_uq"
  ON "subject_consent_acceptance" ("subject_id", "model", "agreement_id", "translation_id");
