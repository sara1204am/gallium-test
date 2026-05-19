-- Add geocoding columns to address_book. Forward-only; the API tolerates
-- nulls and re-geocodes on next write.

ALTER TABLE "address_book"
  ADD COLUMN "latitude" DOUBLE PRECISION,
  ADD COLUMN "longitude" DOUBLE PRECISION,
  ADD COLUMN "geocoded_at" TIMESTAMP(0),
  ADD COLUMN "geocoding_provider" VARCHAR(20);
