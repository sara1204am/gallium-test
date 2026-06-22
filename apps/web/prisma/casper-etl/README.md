# Casper legacy data → gallium (real-data dev seed)

The dev dataset for the Casper modules (beneficiaries, contacts, enrollments,
activity, forms-on-case, outcomes/measurements, engagements, donations) is the
**real legacy Casper data** imported from `casper-zn45`, not synthetic demo
data. This dir holds the reproducible import.

## Files
- **`etl.sql`** — the authoritative ETL. Runs inside the `ga10` DB via
  `postgres_fdw`, reading the legacy DB (loaded as `casper_legacy`) through a
  foreign schema `legacy_src`, and `INSERT…SELECT`-ing into the gallium tables
  with the legacy→gallium transformations (id-preserving). It first deletes the
  demo seed rows (`seed-beneficiary-%` + dependents, demo indicators/scales/
  centers/etc.) so the result is **real-only**.
- **`gallium-data-full.sql.gz`** — a `pg_dump --data-only` snapshot of the
  resulting `ga10` database (config + real Casper data). This is the portable
  seed: load it onto a freshly-migrated empty schema to reproduce the full dev
  state without needing the legacy DB. (~257 beneficiaries, 16 976 measurements,
  787 form responses, 627 enrollments, etc.)

## Reproduce the dev dataset (no legacy DB needed)
```bash
cd apps/web
pnpm db:reset:casper      # prisma migrate reset --skip-seed  +  load the snapshot
```
or manually: `prisma migrate deploy` onto an empty DB, then
`gunzip -c prisma/casper-etl/gallium-data-full.sql.gz | docker exec -i ga10-postgres psql -U ga10 -d ga10`.
(3 benign duplicate-key warnings on config singletons — `system_setting`,
`retention_policy`, `translation_module_settings` — are expected and harmless;
`ON_ERROR_STOP=0` skips them.)

## Regenerate from the legacy DB (when refreshing the snapshot)
1. Put the legacy `pg_dump` at `tmp/casper_zinc45_dumps/casper_zn45.sql` (gitignored — real PII).
2. Load it: `docker exec ga10-postgres psql -U ga10 -d ga10 -c "CREATE DATABASE casper_legacy"` then `docker exec -i ga10-postgres psql -U ga10 -d casper_legacy < tmp/casper_zinc45_dumps/casper_zn45.sql`.
3. Run the ETL: `docker exec -i ga10-postgres psql -U ga10 -d ga10 < apps/web/prisma/casper-etl/etl.sql`.
4. Re-snapshot: `docker exec ga10-postgres pg_dump -U ga10 -d ga10 --data-only --no-owner --no-privileges --disable-triggers | gzip > apps/web/prisma/casper-etl/gallium-data-full.sql.gz`.

## Known gaps / decisions (from the migration)
- **Real PII is kept as-is** (Abel's choice — dev only). Use gallium's anonymizer if a shared/safe env is needed.
- `casper_service_enrollment` (738) not imported — gallium has no service-level enrollment table (service participation lives on `activity_event.service_id`).
- 112 form-lifecycle `activity_event` rows (formCreated/Finalized/Edited) skipped — no gallium target (the 10 `activityLogged` events imported).
- Pathway names were legacy i18n keys → synthesized as `Pathway PW1…PW8`; set real names if desired.
- Catalog items added to render legacy values: `GENDER` (male/female), `CASE_STATUS` (open/closed), `CASE_TYPE` (family_support, residential, counseling, crisis_intervention, adoption, day_care, foster_care, early_childhood, standard_services). `case_status` 'Active Plan'/'Assessment' mapped → `open`.
- Legacy form schemas mapped best-effort to gallium `FormField[]` (radio/multiselect→select, upload→text path); answer `values` preserved intact.
