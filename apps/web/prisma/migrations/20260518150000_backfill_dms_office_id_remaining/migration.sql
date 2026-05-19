-- Backfill dms.office_id for model types not covered by the earlier
-- 20260518141047_add_dms_office_id migration (beneficiary / office / user).
--
-- Each UPDATE is idempotent: the `AND d.office_id IS NULL` guard means
-- re-running never overwrites a value that was already set (e.g. by a future
-- write path that populates office_id at insert time).
--
-- Only model types whose parent table exists in this schema AND carries a
-- direct office_id column are backfilled here. Types with no derivable office
-- (role, dms_def, catalog_item, alert, and legacy-only models such as
-- project / students / casper_*) are intentionally left NULL; an admin sees
-- them, and a scoped office user correctly cannot (fail-closed).

-- model='library' → the library item's own office_id.
UPDATE "dms" d
  SET "office_id" = l."office_id"
  FROM "library" l
  WHERE d."model" = 'library'
    AND d."model_id" = l."id"
    AND d."office_id" IS NULL
    AND l."office_id" IS NOT NULL;

-- model='address_book' → the address_book contact's own office_id.
UPDATE "dms" d
  SET "office_id" = ab."office_id"
  FROM "address_book" ab
  WHERE d."model" = 'address_book'
    AND d."model_id" = ab."id"
    AND d."office_id" IS NULL
    AND ab."office_id" IS NOT NULL;
