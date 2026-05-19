-- PersonAccount + Beneficiary Portal (Tier 3 Wave 1 — opus item)
-- A PersonAccount is the portal-only identity for a Beneficiary (the legacy
-- subject of records, not staff). It has its own credentials, its own JWT
-- with role "portal", and is rejected by all /api/* staff routes.

CREATE TABLE IF NOT EXISTS "person_account" (
  "id"                  VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "beneficiary_id"      VARCHAR(50)  NOT NULL UNIQUE REFERENCES "beneficiary"("id") ON DELETE CASCADE,
  "email"               VARCHAR(254) NOT NULL,
  "phone"               VARCHAR(50),
  "status"              VARCHAR(20)  NOT NULL DEFAULT 'active',
  "last_login_at"       TIMESTAMP(0),
  "password_changed_at" TIMESTAMP(0),
  "soft_delete"         BOOLEAN      NOT NULL DEFAULT FALSE,
  "created_at"          TIMESTAMP(0) NOT NULL DEFAULT now(),
  "updated_at"          FLOAT        NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS "person_account_email_idx" ON "person_account"(LOWER("email"));
CREATE INDEX IF NOT EXISTS "person_account_status_idx" ON "person_account"("status");
CREATE INDEX IF NOT EXISTS "person_account_beneficiary_idx" ON "person_account"("beneficiary_id");

-- Magic link: SHA-256 of the URL-safe token; we store the digest only so a
-- DB leak cannot replay an unconsumed link. TTL 15 min, single use.
CREATE TABLE IF NOT EXISTS "person_account_magic_link" (
  "id"                 VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "person_account_id"  VARCHAR(50)  NOT NULL REFERENCES "person_account"("id") ON DELETE CASCADE,
  "token_hash"         VARCHAR(128) NOT NULL,
  "expires_at"         TIMESTAMP(0) NOT NULL,
  "consumed_at"        TIMESTAMP(0),
  "ip_address"         VARCHAR(45),
  "created_at"         TIMESTAMP(0) NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "person_account_magic_link_token_idx" ON "person_account_magic_link"("token_hash");
CREATE INDEX IF NOT EXISTS "person_account_magic_link_account_idx" ON "person_account_magic_link"("person_account_id");
CREATE INDEX IF NOT EXISTS "person_account_magic_link_expires_idx" ON "person_account_magic_link"("expires_at");

-- OTP: 6-digit code, SHA-256 hashed. TTL 5 min, max 5 verification attempts
-- before the row is consumed and the user must request a new code.
CREATE TABLE IF NOT EXISTS "person_account_otp" (
  "id"                 VARCHAR(50)  PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "person_account_id"  VARCHAR(50)  NOT NULL REFERENCES "person_account"("id") ON DELETE CASCADE,
  "channel"            VARCHAR(20)  NOT NULL DEFAULT 'sms',
  "code_hash"          VARCHAR(128) NOT NULL,
  "expires_at"         TIMESTAMP(0) NOT NULL,
  "consumed_at"        TIMESTAMP(0),
  "attempt_count"      INTEGER      NOT NULL DEFAULT 0,
  "destination"        VARCHAR(50)  NOT NULL,
  "created_at"         TIMESTAMP(0) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "person_account_otp_account_idx" ON "person_account_otp"("person_account_id");
CREATE INDEX IF NOT EXISTS "person_account_otp_expires_idx" ON "person_account_otp"("expires_at");
