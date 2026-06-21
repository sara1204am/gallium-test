-- ============================================================
-- Casper → Gallium ETL  (idempotent)
-- Run: docker exec -i ga10-postgres psql -U ga10 -d ga10 < apps/web/prisma/casper-etl/etl.sql
-- Source DB: casper_legacy (PG16, same host)
-- Target DB: ga10
-- ============================================================

\set ON_ERROR_STOP on

-- ============================================================
-- 0. FDW SETUP — read-only bridge into casper_legacy
-- ============================================================

CREATE EXTENSION IF NOT EXISTS postgres_fdw;

DROP SERVER IF EXISTS casper_src CASCADE;
CREATE SERVER casper_src
  FOREIGN DATA WRAPPER postgres_fdw
  OPTIONS (dbname 'casper_legacy', host 'localhost', port '5432');

CREATE USER MAPPING FOR ga10
  SERVER casper_src
  OPTIONS (user 'ga10', password '');

DROP SCHEMA IF EXISTS legacy_src CASCADE;
CREATE SCHEMA legacy_src;
IMPORT FOREIGN SCHEMA public FROM SERVER casper_src INTO legacy_src;

\echo '--- FDW setup complete ---'

-- ============================================================
-- 1. OFFICES
-- Gallium office rows already exist (seeded with FOC-HQ, etc.).
-- Legacy `office` table has both seed-era rows (soft_delete=t, office01/02/03)
-- and real rows (soft_delete=f). We import only the real legacy offices
-- (soft_delete = false) that don't already exist in ga10 by code.
-- ============================================================

INSERT INTO office (
  id, created_at, updated_at, name, type_id, code, icon,
  country_ct, address, region_ct, city_ct, gps_coordinates,
  phone, notes, office_dependency_id, soft_delete, status
)
SELECT
  o.id,
  o.created_at,
  EXTRACT(EPOCH FROM now())::float,
  o.name,
  -- Map legacy type_id integer → gallium OfficeType enum
  (CASE o.type_id::text
    WHEN '1' THEN 'HQ'
    WHEN '2' THEN 'REGIONAL_OFFICE'
    WHEN '3' THEN 'HOSPITAL'
    WHEN '4' THEN 'CLINIC'
    WHEN '5' THEN 'PHARMACY'
    WHEN '6' THEN 'LABORATORY'
    WHEN '7' THEN 'ADMINISTRATIVE'
    ELSE 'OTHER'
  END)::"OfficeType",
  o.code,
  o.icon,
  o.country_ct,
  o.address,
  o.region_ct,
  o.city_ct,
  o.gps_coordinates,
  o.phone,
  o.notes,
  -- Only set parent ref if the parent is also being imported
  CASE WHEN o.office_dependency_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM legacy_src.office p WHERE p.id = o.office_dependency_id AND p.soft_delete = false)
       THEN o.office_dependency_id
       ELSE NULL END,
  false,
  o.status
FROM legacy_src.office o
WHERE o.soft_delete = false
ON CONFLICT (code) DO NOTHING;

\echo '--- Offices imported ---'

-- ============================================================
-- 2. ORG STRUCTURE: center / service / activity + translations + joins
-- These are fully "casper_" prefixed in legacy, map to gallium's
-- center / service / activity tables (same schema, same IDs).
-- ============================================================

-- 2a. Centers
INSERT INTO center (
  id, created_at, updated_at, soft_delete, status,
  code, name, description, icon, color
)
SELECT
  c.id,
  c.created_at,
  EXTRACT(EPOCH FROM now())::float,
  c.soft_delete,
  c.status,
  c.code,
  c.name,
  c.description,
  c.icon,
  c.color
FROM legacy_src.casper_center c
WHERE c.soft_delete = false
ON CONFLICT (code) DO NOTHING;

-- 2a-i. Center name/description translations → jsonb columns
-- Build translation JSON from casper_center_translation and upsert
UPDATE center g
SET
  name_translations = (
    SELECT jsonb_object_agg(t.lang, t.name)
    FROM legacy_src.casper_center_translation t
    WHERE t.center_id = g.id
  ),
  description_translations = (
    SELECT jsonb_object_agg(t.lang, COALESCE(t.description, ''))
    FROM legacy_src.casper_center_translation t
    WHERE t.center_id = g.id
    HAVING COUNT(*) > 0
  )
WHERE EXISTS (
  SELECT 1 FROM legacy_src.casper_center lc WHERE lc.id = g.id
);

-- 2b. Services
INSERT INTO service (
  id, created_at, updated_at, soft_delete, status,
  code, name, description, icon, color
)
SELECT
  s.id,
  s.created_at,
  EXTRACT(EPOCH FROM now())::float,
  s.soft_delete,
  s.status,
  s.code,
  s.name,
  s.description,
  s.icon,
  s.color
FROM legacy_src.casper_service s
WHERE s.soft_delete = false
ON CONFLICT (code) DO NOTHING;

-- 2b-i. Service translations
UPDATE service g
SET
  name_translations = (
    SELECT jsonb_object_agg(t.lang, t.name)
    FROM legacy_src.casper_service_translation t
    WHERE t.service_id = g.id
  ),
  description_translations = (
    SELECT jsonb_object_agg(t.lang, COALESCE(t.description, ''))
    FROM legacy_src.casper_service_translation t
    WHERE t.service_id = g.id
    HAVING COUNT(*) > 0
  )
WHERE EXISTS (
  SELECT 1 FROM legacy_src.casper_service ls WHERE ls.id = g.id
);

-- 2c. Activities
INSERT INTO activity (
  id, created_at, updated_at, soft_delete, status,
  code, name, description, icon, color
)
SELECT
  a.id,
  a.created_at,
  EXTRACT(EPOCH FROM now())::float,
  a.soft_delete,
  a.status,
  a.code,
  a.name,
  a.description,
  a.icon,
  a.color
FROM legacy_src.casper_activity a
WHERE a.soft_delete = false
ON CONFLICT (code) DO NOTHING;

-- 2c-i. Activity translations
UPDATE activity g
SET
  name_translations = (
    SELECT jsonb_object_agg(t.lang, t.name)
    FROM legacy_src.casper_activity_translation t
    WHERE t.activity_id = g.id
  )
WHERE EXISTS (
  SELECT 1 FROM legacy_src.casper_activity la WHERE la.id = g.id
);

-- 2d. office_center join table
INSERT INTO office_center (
  id, created_at, updated_at, soft_delete, status,
  center_id, office_id, sort_order
)
SELECT
  oc.id,
  oc.created_at,
  EXTRACT(EPOCH FROM now())::float,
  oc.soft_delete,
  oc.status,
  oc.center_id,
  oc.office_id,
  oc.sort_order
FROM legacy_src.casper_office_center oc
WHERE oc.soft_delete = false
  AND EXISTS (SELECT 1 FROM center c WHERE c.id = oc.center_id)
  AND EXISTS (SELECT 1 FROM office o WHERE o.id = oc.office_id)
ON CONFLICT (center_id, office_id) DO NOTHING;

-- 2e. center_service join table
INSERT INTO center_service (
  id, created_at, updated_at, soft_delete, status,
  center_id, service_id, sort_order
)
SELECT
  cs.id,
  cs.created_at,
  EXTRACT(EPOCH FROM now())::float,
  cs.soft_delete,
  cs.status,
  cs.center_id,
  cs.service_id,
  cs.sort_order
FROM legacy_src.casper_center_service cs
WHERE cs.soft_delete = false
  AND EXISTS (SELECT 1 FROM center c WHERE c.id = cs.center_id)
  AND EXISTS (SELECT 1 FROM service s WHERE s.id = cs.service_id)
ON CONFLICT (center_id, service_id) DO NOTHING;

-- 2f. service_activity join table
INSERT INTO service_activity (
  id, created_at, updated_at, soft_delete, status,
  service_id, activity_id, sort_order
)
SELECT
  sa.id,
  sa.created_at,
  EXTRACT(EPOCH FROM now())::float,
  sa.soft_delete,
  sa.status,
  sa.service_id,
  sa.activity_id,
  sa.sort_order
FROM legacy_src.casper_service_activity sa
WHERE sa.soft_delete = false
  AND EXISTS (SELECT 1 FROM service s WHERE s.id = sa.service_id)
  AND EXISTS (SELECT 1 FROM activity a WHERE a.id = sa.activity_id)
ON CONFLICT (service_id, activity_id) DO NOTHING;

\echo '--- Org structure imported ---'

-- ============================================================
-- 3. CATALOG ITEMS — ensure gender + case_type + case_status
--    codes needed by beneficiary rows exist
-- ============================================================

-- Ensure required catalogs exist
INSERT INTO catalog (id, created_at, updated_at, code, name, scope)
VALUES
  (gen_random_uuid()::text, now(), EXTRACT(EPOCH FROM now())::float, 'GENDER', 'Gender', 'global'),
  (gen_random_uuid()::text, now(), EXTRACT(EPOCH FROM now())::float, 'CASE_STATUS', 'Case status', 'global'),
  (gen_random_uuid()::text, now(), EXTRACT(EPOCH FROM now())::float, 'CASE_TYPE', 'Case type', 'global')
ON CONFLICT (code) DO NOTHING;

-- GENDER items (gallium uses lowercase codes, column is gender_ct)
INSERT INTO catalog_item (id, updated_at, catalog_id, code, label, active)
SELECT gen_random_uuid()::text, EXTRACT(EPOCH FROM now())::float, c.id, v.code, v.label, true
FROM catalog c,
     (VALUES ('male','Male'), ('female','Female'), ('non_binary','Non-binary'), ('other','Other')) AS v(code, label)
WHERE c.code = 'GENDER'
ON CONFLICT (catalog_id, code) DO NOTHING;

-- CASE_STATUS items
INSERT INTO catalog_item (id, updated_at, catalog_id, code, label, active)
SELECT gen_random_uuid()::text, EXTRACT(EPOCH FROM now())::float, c.id, v.code, v.label, true
FROM catalog c,
     (VALUES
       ('open','Open'),
       ('closed','Closed'),
       ('active_plan','Active Plan'),
       ('assessment','Assessment')
     ) AS v(code, label)
WHERE c.code = 'CASE_STATUS'
ON CONFLICT (catalog_id, code) DO NOTHING;

-- CASE_TYPE items
INSERT INTO catalog_item (id, updated_at, catalog_id, code, label, active)
SELECT gen_random_uuid()::text, EXTRACT(EPOCH FROM now())::float, c.id, v.code, v.label, true
FROM catalog c,
     (VALUES
       ('family_support','Family Support'),
       ('residential','Residential'),
       ('counseling','Counseling'),
       ('crisis_intervention','Crisis Intervention'),
       ('adoption','Adoption'),
       ('day_care','Day Care'),
       ('foster_care','Foster Care'),
       ('early_childhood','Early Childhood'),
       ('standard_services','Standard Services')
     ) AS v(code, label)
WHERE c.code = 'CASE_TYPE'
ON CONFLICT (catalog_id, code) DO NOTHING;

\echo '--- Catalog items ensured ---'

-- ============================================================
-- 4. BENEFICIARIES  (casper_youth → beneficiary)
-- Delete seed beneficiaries first, then insert real ones.
-- case_code has UNIQUE constraint — use ON CONFLICT to skip dups.
-- ============================================================

-- Remove seed-only beneficiaries (seed IDs use this pattern)
DELETE FROM beneficiary WHERE id LIKE 'seed-beneficiary-%';

-- Insert real beneficiaries from casper_legacy
INSERT INTO beneficiary (
  id, created_at, updated_at, soft_delete,
  first_name, last_name,
  birth_date,
  gender_ct,
  status,
  office_id,
  case_code,
  case_type,
  case_status,
  case_closed_at,
  case_closed_by,
  case_close_reason,
  case_archived_at,
  case_archived_by,
  referral_date,
  assigned_worker_id
)
SELECT
  y.id,
  y.created_at,
  EXTRACT(EPOCH FROM now())::float,
  y.soft_delete,
  y.child_first_name,
  y.child_last_name,
  y.birth_date::date,
  -- normalize gender
  CASE y.gender
    WHEN 'Male'   THEN 'male'
    WHEN 'Female' THEN 'female'
    ELSE lower(replace(y.gender, ' ', '_'))
  END,
  -- portal status: active for open cases, inactive for closed/archived
  CASE
    WHEN y.archived_at IS NOT NULL THEN 'inactive'
    WHEN y.case_status = 'Closed'  THEN 'inactive'
    ELSE 'active'
  END,
  -- office_id: only if the office exists in gallium
  CASE WHEN EXISTS (SELECT 1 FROM office o WHERE o.id = y.office_id) THEN y.office_id ELSE NULL END,
  y.case_code,
  -- normalize case_type
  CASE y.case_type
    WHEN 'Family Support'      THEN 'family_support'
    WHEN 'Residential'         THEN 'residential'
    WHEN 'Counseling'          THEN 'counseling'
    WHEN 'Crisis Intervention' THEN 'crisis_intervention'
    WHEN 'Adoption'            THEN 'adoption'
    WHEN 'Day Care'            THEN 'day_care'
    WHEN 'Foster Care'         THEN 'foster_care'
    WHEN 'Early Childhood'     THEN 'early_childhood'
    WHEN 'Standard Services'   THEN 'standard_services'
    ELSE lower(replace(y.case_type, ' ', '_'))
  END,
  -- normalize case_status (gallium: open|closed|archived)
  CASE y.case_status
    WHEN 'Open'         THEN 'open'
    WHEN 'Closed'       THEN 'closed'
    WHEN 'Active Plan'  THEN 'open'
    WHEN 'Assessment'   THEN 'open'
    ELSE 'open'
  END,
  y.closed_at,
  y.closed_by,
  y.closed_reason,
  y.archived_at,
  y.archived_by,
  y.referral_date::date,
  -- assigned_worker: only if user exists in gallium
  CASE WHEN y.assigned_worker IS NOT NULL
       AND EXISTS (SELECT 1 FROM "user" u WHERE u.id = y.assigned_worker)
       THEN y.assigned_worker ELSE NULL END
FROM legacy_src.casper_youth y
ON CONFLICT (id) DO NOTHING;

\echo '--- Beneficiaries imported ---'

-- ============================================================
-- 5. BENEFICIARY CONTACTS  (casper_person → beneficiary_contact)
-- ============================================================

INSERT INTO beneficiary_contact (
  id, created_at, updated_at, soft_delete,
  beneficiary_id, first_name, last_name,
  relationship, primary_contact, phone, email, notes
)
SELECT
  p.id,
  p.created_at,
  p.created_at,  -- beneficiary_contact.updated_at is TIMESTAMP, not float
  p.soft_delete,
  p.casper_youth_id,
  COALESCE(p.first_name, ''),
  COALESCE(p.last_name, ''),
  COALESCE(p.relationship, 'other'),
  COALESCE(p.primary_contact, false),
  p.phone,
  p.email,
  p.notes
FROM legacy_src.casper_person p
WHERE p.soft_delete = false
  AND EXISTS (SELECT 1 FROM beneficiary b WHERE b.id = p.casper_youth_id)
ON CONFLICT (id) DO NOTHING;

\echo '--- Contacts imported ---'

-- ============================================================
-- 6. MEASUREMENT SCALES + SCALE OPTIONS
-- The 4 scales used in measurements (PROF_1_5, LIKERT_1_5,
-- RISK_LEVEL, CHANGE_RATING) already exist as seed rows.
-- We use ON CONFLICT to ensure they're present.
-- The legacy also has REACH_COUNT (0 measurements) — skip it.
-- ============================================================

-- Ensure scales are present (idempotent insert using legacy IDs)
INSERT INTO measurement_scale (id, created_at, updated_at, soft_delete, code, name, kind)
SELECT
  ms.id,
  ms.created_at,
  EXTRACT(EPOCH FROM now())::float,
  ms.soft_delete,
  ms.code,
  -- derive human name from name_key
  CASE ms.code
    WHEN 'PROF_1_5'      THEN 'Proficiency 1-5'
    WHEN 'LIKERT_1_5'    THEN 'Likert 1-5'
    WHEN 'GOAL_STATUS'   THEN 'Goal Status'
    WHEN 'CHANGE_RATING' THEN 'Change Rating'
    WHEN 'RISK_LEVEL'    THEN 'Risk Level'
    WHEN 'REACH_COUNT'   THEN 'Reach Count'
    ELSE ms.code
  END,
  ms.kind
FROM legacy_src.casper_measurement_scale ms
WHERE ms.soft_delete = false
  AND ms.code != 'REACH_COUNT'   -- not used in any measurement
ON CONFLICT (code) DO NOTHING;

-- Scale options
INSERT INTO scale_option (id, updated_at, soft_delete, scale_id, code, label, rank, is_na, sort_order)
SELECT
  so.id,
  EXTRACT(EPOCH FROM now())::float,
  so.soft_delete,
  ms.id,   -- resolve scale UUID from code
  so.code,
  -- derive human label from label_key: take everything after last '.'
  split_part(so.label_key, '.', array_length(string_to_array(so.label_key, '.'), 1)),
  so.rank,
  so.is_na,
  so.sort_order
FROM legacy_src.casper_scale_option so
JOIN measurement_scale ms ON ms.code = so.scale_code
WHERE so.soft_delete = false
ON CONFLICT (scale_id, code) DO NOTHING;

\echo '--- Scales + options imported ---'

-- ============================================================
-- 7. INDICATORS
-- All 53 indicators already exist as seed rows in gallium
-- (matching by code). We just ensure they are all present using
-- the legacy IDs; the ON CONFLICT handles existing rows.
-- ============================================================

INSERT INTO indicator (
  id, created_at, updated_at, soft_delete, code, name, domain, scale_id, status
)
SELECT
  li.id,
  li.created_at,
  EXTRACT(EPOCH FROM now())::float,
  li.soft_delete,
  li.code,
  -- derive human name from name_key
  initcap(replace(replace(split_part(li.name_key, '.', 3), '_', ' '), '-', ' ')),
  li.domain,
  ms.id,
  li.status
FROM legacy_src.casper_indicator li
JOIN measurement_scale ms ON ms.code = li.scale_code
WHERE li.soft_delete = false
ON CONFLICT (code) DO NOTHING;

\echo '--- Indicators imported ---'

-- ============================================================
-- 8. PATHWAYS  (casper_pathway → pathway)
-- Gallium has only 1 seed pathway (YOUTH_DEV). Legacy has 8 (PW1..PW8).
-- The pathway table uses code as unique key. Add the real pathways.
-- ============================================================

-- Remove seed pathway that won't match legacy
DELETE FROM engagement WHERE pathway_id IN (SELECT id FROM pathway WHERE id LIKE 'seed-%');
DELETE FROM pathway WHERE id LIKE 'seed-%';

INSERT INTO pathway (
  id, created_at, updated_at, soft_delete, status,
  code, name
)
SELECT
  p.id,
  p.created_at,
  EXTRACT(EPOCH FROM now())::float,
  p.soft_delete,
  p.status,
  p.code,
  -- derive English name from name_key: 'casper.pathways.PW1' → 'Pathway PW1'
  'Pathway ' || p.code
FROM legacy_src.casper_pathway p
WHERE p.soft_delete = false
ON CONFLICT (code) DO NOTHING;

\echo '--- Pathways imported ---'

-- ============================================================
-- 9. ENGAGEMENTS  (casper_engagement → engagement)
-- FK: beneficiary_id, pathway_id
-- ============================================================

-- Remove seed enrollments/engagements for seed beneficiaries
-- (already deleted with the beneficiary cascade, but explicit is clearer)

INSERT INTO engagement (
  id, created_at, updated_at, soft_delete,
  beneficiary_id, pathway_id,
  engagement_status,
  subscribed_at, subscribed_by,
  closed_at, closed_by, notes
)
SELECT
  e.id,
  e.created_at,
  EXTRACT(EPOCH FROM now())::float,
  e.soft_delete,
  e.casper_youth_id,
  p.id,   -- resolve pathway UUID by code
  -- normalize status
  CASE e.engagement_status
    WHEN 'Open'   THEN 'open'
    WHEN 'Closed' THEN 'closed'
    ELSE lower(e.engagement_status)
  END,
  e.opened_at,
  CASE WHEN e.opened_by IS NOT NULL AND EXISTS (SELECT 1 FROM "user" u WHERE u.id = e.opened_by)
       THEN e.opened_by ELSE NULL END,
  e.closed_at,
  CASE WHEN e.closed_by IS NOT NULL AND EXISTS (SELECT 1 FROM "user" u WHERE u.id = e.closed_by)
       THEN e.closed_by ELSE NULL END,
  e.notes
FROM legacy_src.casper_engagement e
JOIN pathway p ON p.code = e.pathway_code
WHERE e.soft_delete = false
  AND EXISTS (SELECT 1 FROM beneficiary b WHERE b.id = e.casper_youth_id)
ON CONFLICT (id) DO NOTHING;

\echo '--- Engagements imported ---'

-- ============================================================
-- 10. CENTER ENROLLMENTS  (casper_youth_center_enrollment → center_enrollment)
-- ============================================================

-- Clear seed-center enrollments for seed beneficiaries (already cascaded from beneficiary delete)
DELETE FROM center_enrollment WHERE id IN (
  SELECT ce.id FROM center_enrollment ce
  WHERE NOT EXISTS (SELECT 1 FROM beneficiary b WHERE b.id = ce.beneficiary_id)
);

INSERT INTO center_enrollment (
  id, created_at, updated_at, soft_delete,
  beneficiary_id, center_id,
  status, enrolled_at, enrolled_by,
  closed_at, closed_by, close_reason,
  recommended_by, notes,
  enrollment_reason_code, closure_reason_code
)
SELECT
  e.id,
  e.created_at,
  EXTRACT(EPOCH FROM now())::float,
  e.soft_delete,
  e.casper_youth_id,
  e.center_id,
  -- normalize status
  CASE e.enrollment_status
    WHEN 'Enrolled' THEN 'open'
    WHEN 'Closed'   THEN 'closed'
    ELSE lower(e.enrollment_status)
  END,
  e.enrolled_at,
  CASE WHEN e.enrolled_by IS NOT NULL AND EXISTS (SELECT 1 FROM "user" u WHERE u.id = e.enrolled_by)
       THEN e.enrolled_by ELSE NULL END,
  e.closed_at,
  CASE WHEN e.closed_by IS NOT NULL AND EXISTS (SELECT 1 FROM "user" u WHERE u.id = e.closed_by)
       THEN e.closed_by ELSE NULL END,
  e.closure_notes,
  e.recommended_by,
  e.notes,
  e.enrollment_reason_code,
  e.closure_reason_code
FROM legacy_src.casper_youth_center_enrollment e
WHERE e.soft_delete = false
  AND EXISTS (SELECT 1 FROM beneficiary b WHERE b.id = e.casper_youth_id)
  AND EXISTS (SELECT 1 FROM center c WHERE c.id = e.center_id)
ON CONFLICT (id) DO NOTHING;

\echo '--- Center enrollments imported ---'

-- ============================================================
-- 11. ACTIVITY EVENTS  (casper_activity_event → activity_event)
-- Only import events of type 'activityLogged' (the rest are form
-- lifecycle events that have no mapping in gallium's activity_event).
-- ============================================================

INSERT INTO activity_event (
  id, created_at, updated_at, soft_delete,
  beneficiary_id, activity_id,
  center_id, service_id,
  session_id, specialist_id,
  hours, hours_kind,
  event_date, notes, created_by,
  delivery_mode, location_detail
)
SELECT
  ae.id,
  ae.created_at,
  EXTRACT(EPOCH FROM now())::float,
  ae.soft_delete,
  ae.casper_youth_id,
  ae.activity_id,
  -- center_id only if it exists
  CASE WHEN ae.center_id IS NOT NULL AND EXISTS (SELECT 1 FROM center c WHERE c.id = ae.center_id)
       THEN ae.center_id ELSE NULL END,
  -- service_id: in legacy this is a varchar key (service.code), resolve to id
  CASE WHEN ae.service_key IS NOT NULL
       THEN (SELECT s.id FROM service s WHERE s.code = ae.service_key LIMIT 1)
       ELSE NULL END,
  ae.session_id,
  -- specialist_id: user FK
  CASE WHEN ae.specialist_id IS NOT NULL AND EXISTS (SELECT 1 FROM "user" u WHERE u.id = ae.specialist_id)
       THEN ae.specialist_id ELSE NULL END,
  COALESCE(ae.hours, 0),
  COALESCE(ae.hours_kind, 'direct'),
  ae.event_date,
  ae.notes,
  -- actor maps to created_by
  CASE WHEN ae.actor IS NOT NULL AND EXISTS (SELECT 1 FROM "user" u WHERE u.id = ae.actor)
       THEN ae.actor ELSE NULL END,
  ae.delivery_mode,
  ae.location_detail
FROM legacy_src.casper_activity_event ae
WHERE ae.soft_delete = false
  AND ae.event_type = 'activityLogged'
  AND ae.activity_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM activity a WHERE a.id = ae.activity_id)
  AND EXISTS (SELECT 1 FROM beneficiary b WHERE b.id = ae.casper_youth_id)
ON CONFLICT (id) DO NOTHING;

\echo '--- Activity events imported ---'

-- ============================================================
-- 12. MEASUREMENTS  (casper_measurement → measurement)
-- Uses indicator code + scale code soft refs → resolve to UUIDs.
-- ============================================================

-- Remove seed measurements (there are 0 in the current db, but be safe)
DELETE FROM measurement WHERE beneficiary_id NOT IN (SELECT id FROM beneficiary);

INSERT INTO measurement (
  id, created_at, updated_at, soft_delete,
  indicator_id, beneficiary_id, office_id, scale_id,
  value_num, value_code,
  measured_on,
  source_response_id, source_field_name, source_form_definition_id
)
SELECT
  m.id,
  m.created_at,
  EXTRACT(EPOCH FROM now())::float,
  m.soft_delete,
  ind.id,    -- resolve indicator UUID by code
  m.casper_youth_id,
  CASE WHEN m.office_id IS NOT NULL AND EXISTS (SELECT 1 FROM office o WHERE o.id = m.office_id)
       THEN m.office_id ELSE NULL END,
  sc.id,     -- resolve scale UUID by code
  m.value_num,
  m.value_code,
  m.measured_on,
  -- source_form_instance_id maps to source_response_id (soft ref — keep as-is)
  m.source_form_instance_id,
  m.source_field_key,
  m.source_form_id
FROM legacy_src.casper_measurement m
JOIN indicator ind ON ind.code = m.indicator_code
JOIN measurement_scale sc ON sc.code = m.scale_code
WHERE m.soft_delete = false
  AND EXISTS (SELECT 1 FROM beneficiary b WHERE b.id = m.casper_youth_id)
ON CONFLICT (id) DO NOTHING;

\echo '--- Measurements imported ---'

-- ============================================================
-- 13. DONATIONS  (casper_donation → donation)
-- casper_donation_line → donation_line (mapped via donation_item join)
-- ============================================================

INSERT INTO donation (
  id, created_at, updated_at, soft_delete,
  beneficiary_id, donated_at, notes, created_by
)
SELECT
  d.id,
  d.created_at,
  EXTRACT(EPOCH FROM now())::float,
  d.soft_delete,
  d.casper_youth_id,
  d.donated_at,
  d.notes,
  CASE WHEN d.recorded_by IS NOT NULL AND EXISTS (SELECT 1 FROM "user" u WHERE u.id = d.recorded_by)
       THEN d.recorded_by ELSE NULL END
FROM legacy_src.casper_donation d
WHERE d.soft_delete = false
  AND EXISTS (SELECT 1 FROM beneficiary b WHERE b.id = d.casper_youth_id)
ON CONFLICT (id) DO NOTHING;

\echo '--- Donations imported ---'

-- ============================================================
-- 15. FORMS DOMAIN
--
-- Sources:
--   legacy_src.casper_form_template  (89 total; 29 published + 24 archived used)
--   legacy_src.casper_form_instance  (787 total)
--   legacy_src.casper_indicator_field_binding (71 total)
--
-- Targets:
--   form_definition            — one row per unique form_id (prefer published template)
--   beneficiary_form_assignment — one row per instance (preserve instance.id)
--   form_response              — one row per instance with data (id = 'r-'||instance.id)
--   indicator_field_binding    — one row per binding (preserve legacy id)
--
-- Schema mapping notes:
--   Legacy schema is always a jsonb array of field descriptors:
--     { key, type, label, validators?, options?, ... }
--   Gallium FormField[] expects { name, type, label }.
--   Mapping: key→name, type→type (normalised below), label→label.
--   Legacy field types mapped to gallium equivalents:
--     text/textarea/number/checkbox/select → unchanged
--     radio → select (radio is not a gallium type; semantically equivalent)
--     datetime → date
--     multiselect → select (best-effort; keeps data intact in form_response.values)
--     upload → text (file path placeholder; no file data migrated)
--     calculate/hidden → text
--     title/end_section/message/spacer/separator → layout pseudo-fields, kept with type=text
--   Fields with null key (empty schema or pure layout) are skipped per-field.
--
-- Deduplication: when multiple templates share the same form_id, prefer
--   published > archived, then highest version. Drafts are skipped entirely
--   (no instances reference draft-only forms).
-- ============================================================

-- ─── 15a. form_definition — one row per canonical form_id ─────────────────────
--
-- Slug = form_id (max 46 chars, fits VarChar(100)).
-- Preserve legacy template.id as the form_definition.id so measurements'
-- soft-refs (source_form_definition_id) remain meaningful.
-- Fields: build a minimal FormField[] from the schema array:
--   for each element that has a non-null "key" → { name, type, label }
-- Approval workflow: copy approval_required + approver_roles from the template.
-- Status: 'active' for all (both published and archived templates are real forms).
--
-- NOTE: The 3 existing seed form_definitions (slugs: contact-information,
-- feedback-survey, beneficiary_base) have NO slug collision with any legacy
-- form_id, confirmed by prior query. No suffix/skip needed.

INSERT INTO form_definition (
  id,
  slug,
  name,
  description,
  version,
  fields,
  status,
  soft_delete,
  created_at,
  updated_at,
  approval_required,
  approver_roles
)
WITH ranked_templates AS (
  -- Pick one canonical template per form_id: published > archived, then
  -- non-soft-deleted preferred, then highest version.
  -- NOTE: soft_delete is NOT filtered here — many archived templates have
  -- soft_delete=true but are still the only schema source for their form_id.
  SELECT
    form_id,
    id            AS template_id,
    name,
    COALESCE(version, 1) AS version,
    schema,
    approval_required,
    approver_roles,
    created_at,
    ROW_NUMBER() OVER (
      PARTITION BY form_id
      ORDER BY
        CASE status WHEN 'published' THEN 1 WHEN 'archived' THEN 2 ELSE 99 END,
        CASE WHEN soft_delete = false THEN 1 ELSE 2 END,
        COALESCE(version, 0) DESC
    ) AS rn
  FROM legacy_src.casper_form_template
  WHERE status IN ('published', 'archived')
)
SELECT
  rt.template_id                     AS id,
  rt.form_id                         AS slug,
  rt.name                            AS name,
  NULL::text                         AS description,
  rt.version                         AS version,
  -- Build FormField[]: filter schema elements that have a non-null 'key',
  -- then map to { name, type, label }.
  COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object(
          'name',  elem->>'key',
          'type',  CASE elem->>'type'
                     WHEN 'radio'       THEN 'select'
                     WHEN 'datetime'    THEN 'date'
                     WHEN 'multiselect' THEN 'select'
                     WHEN 'upload'      THEN 'text'
                     WHEN 'calculate'   THEN 'text'
                     WHEN 'hidden'      THEN 'text'
                     WHEN 'title'       THEN 'text'
                     WHEN 'end_section' THEN 'text'
                     WHEN 'message'     THEN 'text'
                     WHEN 'spacer'      THEN 'text'
                     WHEN 'separator'   THEN 'text'
                     ELSE COALESCE(elem->>'type', 'text')
                   END,
          'label', COALESCE(
                     NULLIF(elem->>'label', ''),
                     elem->>'text',
                     elem->>'key'
                   )
        )
      )
      FROM jsonb_array_elements(rt.schema) AS elem
      WHERE (elem->>'key') IS NOT NULL
        AND (elem->>'key') <> ''
    ),
    '[]'::jsonb
  )                                  AS fields,
  'active'                           AS status,
  false                              AS soft_delete,
  rt.created_at                      AS created_at,
  EXTRACT(EPOCH FROM now())::float   AS updated_at,
  COALESCE(rt.approval_required, false) AS approval_required,
  rt.approver_roles                  AS approver_roles
FROM ranked_templates rt
WHERE rt.rn = 1
ON CONFLICT (slug) DO NOTHING;

\echo '--- form_definition imported ---'

-- ─── 15b. beneficiary_form_assignment — one row per instance ──────────────────
--
-- id        = instance.id (UUID, 36 chars, fits VarChar(50))
-- formStatus mapping:
--   'Draft'             → 'draft'
--   'Final'             → 'approved'
--   'PendingApproval'   → 'pending_approval'  (none in data but handled)
-- status mapping (outer assignment lifecycle):
--   'Final' → 'completed', else → 'pending'
-- approvedBy: only set if the user exists in gallium (many legacy users may not).
-- Instances whose form_id has no resolvable form_definition are skipped.

INSERT INTO beneficiary_form_assignment (
  id,
  beneficiary_id,
  form_definition_id,
  assigned_at,
  assigned_by,
  completed_at,
  status,
  form_status,
  approval_required,
  approver_roles,
  approved_by,
  approved_at,
  rejection_reason,
  note
)
SELECT
  fi.id,
  fi.casper_youth_id,
  fd.id                                            AS form_definition_id,
  fi.created_at                                    AS assigned_at,
  -- assigned_by: created_by if they exist in gallium
  CASE WHEN fi.created_by IS NOT NULL
            AND EXISTS (SELECT 1 FROM "user" u WHERE u.id = fi.created_by)
       THEN fi.created_by ELSE NULL END            AS assigned_by,
  fi.completed_at,
  -- outer lifecycle status
  CASE fi.form_status
    WHEN 'Final' THEN 'completed'
    ELSE 'pending'
  END                                              AS status,
  -- approval-workflow formStatus
  CASE fi.form_status
    WHEN 'Draft'           THEN 'draft'
    WHEN 'Final'           THEN 'approved'
    WHEN 'PendingApproval' THEN 'pending_approval'
    ELSE 'draft'
  END                                              AS form_status,
  COALESCE(fd.approval_required, false)            AS approval_required,
  fd.approver_roles,
  -- approved_by only if user exists in gallium
  CASE WHEN fi.approved_by IS NOT NULL
            AND EXISTS (SELECT 1 FROM "user" u WHERE u.id = fi.approved_by)
       THEN fi.approved_by ELSE NULL END           AS approved_by,
  fi.approved_at,
  NULL::text                                       AS rejection_reason,
  fi.approved_comment                              AS note
FROM legacy_src.casper_form_instance fi
JOIN form_definition fd ON fd.slug = fi.form_id
WHERE fi.soft_delete = false
  AND EXISTS (SELECT 1 FROM beneficiary b WHERE b.id = fi.casper_youth_id)
ON CONFLICT (id) DO NOTHING;

-- Report skipped instances (form_id has no resolvable form_definition)
DO $$
DECLARE v_skipped int;
BEGIN
  SELECT COUNT(*) INTO v_skipped
  FROM legacy_src.casper_form_instance fi
  WHERE fi.soft_delete = false
    AND NOT EXISTS (SELECT 1 FROM form_definition fd WHERE fd.slug = fi.form_id);
  IF v_skipped > 0 THEN
    RAISE WARNING 'FORMS ETL: % instance(s) skipped — form_id not in form_definition', v_skipped;
  END IF;
END $$;

\echo '--- beneficiary_form_assignment imported ---'

-- ─── 15c. form_response — one row per instance that has data ──────────────────
--
-- id: 'r-' || instance.id  (2 + 36 = 38 chars, fits VarChar(50), unique).
-- recordModel = 'beneficiary_form_assignment'
-- recordId    = instance.id
-- values      = data (jsonb) — the raw answer dict preserved as-is
-- status mapping mirrors formStatus:
--   Final → 'approved', Draft → 'draft', PendingApproval → 'pending_approval'
-- userId: completed_by ?? created_by, only if exists in gallium; NULL allowed.
-- All 787 instances have non-null data, so we insert all.

INSERT INTO form_response (
  id,
  form_definition_id,
  user_id,
  values,
  submitted_at,
  record_id,
  record_model,
  status
)
SELECT
  'r-' || fi.id                                    AS id,
  fd.id                                            AS form_definition_id,
  -- prefer completed_by, fall back to created_by; only if user exists in gallium
  CASE
    WHEN fi.completed_by IS NOT NULL
         AND EXISTS (SELECT 1 FROM "user" u WHERE u.id = fi.completed_by)
    THEN fi.completed_by
    WHEN fi.created_by IS NOT NULL
         AND EXISTS (SELECT 1 FROM "user" u WHERE u.id = fi.created_by)
    THEN fi.created_by
    ELSE NULL
  END                                              AS user_id,
  fi.data                                          AS values,
  COALESCE(fi.completed_at, fi.created_at)        AS submitted_at,
  fi.id                                            AS record_id,
  'beneficiary_form_assignment'                    AS record_model,
  CASE fi.form_status
    WHEN 'Final'           THEN 'approved'
    WHEN 'Draft'           THEN 'draft'
    WHEN 'PendingApproval' THEN 'pending_approval'
    ELSE 'draft'
  END                                              AS status
FROM legacy_src.casper_form_instance fi
JOIN form_definition fd ON fd.slug = fi.form_id
WHERE fi.soft_delete = false
  AND fi.data IS NOT NULL
  AND EXISTS (SELECT 1 FROM beneficiary b WHERE b.id = fi.casper_youth_id)
ON CONFLICT (id) DO NOTHING;

\echo '--- form_response imported ---'

-- ─── 15d. indicator_field_binding — wire forms to indicators ──────────────────
--
-- All 71 legacy bindings are expected to resolve:
--   form_id      → form_definition (by slug)
--   indicator_code → indicator (by code)
--   scale_code   → measurement_scale (by code)
-- Unique constraint: (form_definition_id, field_name).
-- Skip + warn any that don't resolve (FK safety).

INSERT INTO indicator_field_binding (
  id,
  created_at,
  updated_at,
  soft_delete,
  form_definition_id,
  field_name,
  indicator_id,
  scale_id,
  value_map
)
SELECT
  b.id,
  b.created_at,
  EXTRACT(EPOCH FROM now())::float   AS updated_at,
  COALESCE(b.soft_delete, false)     AS soft_delete,
  fd.id                              AS form_definition_id,
  b.field_key                        AS field_name,
  ind.id                             AS indicator_id,
  ms.id                              AS scale_id,
  b.value_map
FROM legacy_src.casper_indicator_field_binding b
JOIN form_definition   fd  ON fd.slug  = b.form_id
JOIN indicator         ind ON ind.code = b.indicator_code
JOIN measurement_scale ms  ON ms.code  = b.scale_code
WHERE COALESCE(b.soft_delete, false) = false
ON CONFLICT (form_definition_id, field_name) DO NOTHING;

-- Warn on unresolved bindings
DO $$
DECLARE v_unresolved int;
BEGIN
  SELECT COUNT(*) INTO v_unresolved
  FROM legacy_src.casper_indicator_field_binding b
  WHERE NOT EXISTS (SELECT 1 FROM form_definition fd  WHERE fd.slug  = b.form_id)
     OR NOT EXISTS (SELECT 1 FROM indicator       ind WHERE ind.code = b.indicator_code)
     OR NOT EXISTS (SELECT 1 FROM measurement_scale ms WHERE ms.code = b.scale_code);
  IF v_unresolved > 0 THEN
    RAISE WARNING 'FORMS ETL: % indicator_field_binding row(s) could not be resolved and were skipped', v_unresolved;
  END IF;
END $$;

\echo '--- indicator_field_binding imported ---'

-- ============================================================
-- 16. TEAR DOWN FDW
-- ============================================================

DROP SCHEMA IF EXISTS legacy_src CASCADE;
DROP SERVER IF EXISTS casper_src CASCADE;

\echo '--- FDW torn down ---'

-- ============================================================
-- VERIFICATION REPORT
-- ============================================================

\echo ''
\echo '======= VERIFICATION REPORT ======='

SELECT 'offices'              AS domain,
       (SELECT COUNT(*) FROM office WHERE soft_delete = false)            AS gallium_count;
SELECT 'centers'              AS domain,
       (SELECT COUNT(*) FROM center WHERE soft_delete = false)            AS gallium_count;
SELECT 'services'             AS domain,
       (SELECT COUNT(*) FROM service WHERE soft_delete = false)           AS gallium_count;
SELECT 'activities'           AS domain,
       (SELECT COUNT(*) FROM activity WHERE soft_delete = false)          AS gallium_count;
SELECT 'office_center_links'  AS domain,
       (SELECT COUNT(*) FROM office_center WHERE soft_delete = false)     AS gallium_count;
SELECT 'center_service_links' AS domain,
       (SELECT COUNT(*) FROM center_service WHERE soft_delete = false)    AS gallium_count;
SELECT 'service_activity_links' AS domain,
       (SELECT COUNT(*) FROM service_activity WHERE soft_delete = false)  AS gallium_count;
SELECT 'beneficiaries'        AS domain,
       (SELECT COUNT(*) FROM beneficiary WHERE soft_delete = false)       AS gallium_count;
SELECT 'contacts'             AS domain,
       (SELECT COUNT(*) FROM beneficiary_contact WHERE soft_delete = false) AS gallium_count;
SELECT 'pathways'             AS domain,
       (SELECT COUNT(*) FROM pathway WHERE soft_delete = false)           AS gallium_count;
SELECT 'engagements'          AS domain,
       (SELECT COUNT(*) FROM engagement WHERE soft_delete = false)        AS gallium_count;
SELECT 'center_enrollments'   AS domain,
       (SELECT COUNT(*) FROM center_enrollment WHERE soft_delete = false) AS gallium_count;
SELECT 'activity_events'      AS domain,
       (SELECT COUNT(*) FROM activity_event WHERE soft_delete = false)    AS gallium_count;
SELECT 'measurement_scales'   AS domain,
       (SELECT COUNT(*) FROM measurement_scale WHERE soft_delete = false) AS gallium_count;
SELECT 'scale_options'        AS domain,
       (SELECT COUNT(*) FROM scale_option WHERE soft_delete = false)      AS gallium_count;
SELECT 'indicators'           AS domain,
       (SELECT COUNT(*) FROM indicator WHERE soft_delete = false)         AS gallium_count;
SELECT 'measurements'         AS domain,
       (SELECT COUNT(*) FROM measurement WHERE soft_delete = false)       AS gallium_count;
SELECT 'donations'            AS domain,
       (SELECT COUNT(*) FROM donation WHERE soft_delete = false)          AS gallium_count;
SELECT 'form_definitions'     AS domain,
       (SELECT COUNT(*) FROM form_definition WHERE soft_delete = false)   AS gallium_count;
SELECT 'form_assignments'     AS domain,
       (SELECT COUNT(*) FROM beneficiary_form_assignment)                 AS gallium_count;
SELECT 'form_responses'       AS domain,
       (SELECT COUNT(*) FROM form_response)                               AS gallium_count;
SELECT 'indicator_bindings'   AS domain,
       (SELECT COUNT(*) FROM indicator_field_binding WHERE soft_delete = false) AS gallium_count;

\echo ''
\echo '--- FK integrity checks ---'

-- Orphan measurements
SELECT 'orphan_measurements' AS check_name,
       COUNT(*) AS count
FROM measurement m
WHERE NOT EXISTS (SELECT 1 FROM beneficiary b WHERE b.id = m.beneficiary_id)
   OR NOT EXISTS (SELECT 1 FROM indicator i WHERE i.id = m.indicator_id)
   OR NOT EXISTS (SELECT 1 FROM measurement_scale s WHERE s.id = m.scale_id);

-- Orphan engagements
SELECT 'orphan_engagements' AS check_name,
       COUNT(*) AS count
FROM engagement e
WHERE NOT EXISTS (SELECT 1 FROM beneficiary b WHERE b.id = e.beneficiary_id)
   OR NOT EXISTS (SELECT 1 FROM pathway p WHERE p.id = e.pathway_id);

-- Orphan center_enrollments
SELECT 'orphan_center_enrollments' AS check_name,
       COUNT(*) AS count
FROM center_enrollment ce
WHERE NOT EXISTS (SELECT 1 FROM beneficiary b WHERE b.id = ce.beneficiary_id)
   OR NOT EXISTS (SELECT 1 FROM center c WHERE c.id = ce.center_id);

-- Orphan activity_events
SELECT 'orphan_activity_events' AS check_name,
       COUNT(*) AS count
FROM activity_event ae
WHERE NOT EXISTS (SELECT 1 FROM beneficiary b WHERE b.id = ae.beneficiary_id)
   OR NOT EXISTS (SELECT 1 FROM activity a WHERE a.id = ae.activity_id);

-- Orphan beneficiary_form_assignment (both FKs must resolve)
SELECT 'orphan_form_assignments' AS check_name,
       COUNT(*) AS count
FROM beneficiary_form_assignment bfa
WHERE NOT EXISTS (SELECT 1 FROM beneficiary b WHERE b.id = bfa.beneficiary_id)
   OR NOT EXISTS (SELECT 1 FROM form_definition fd WHERE fd.id = bfa.form_definition_id);

-- Orphan form_response
SELECT 'orphan_form_responses' AS check_name,
       COUNT(*) AS count
FROM form_response fr
WHERE NOT EXISTS (SELECT 1 FROM form_definition fd WHERE fd.id = fr.form_definition_id);

-- Orphan indicator_field_binding
SELECT 'orphan_indicator_bindings' AS check_name,
       COUNT(*) AS count
FROM indicator_field_binding ifb
WHERE NOT EXISTS (SELECT 1 FROM form_definition fd WHERE fd.id = ifb.form_definition_id)
   OR NOT EXISTS (SELECT 1 FROM indicator i WHERE i.id = ifb.indicator_id)
   OR NOT EXISTS (SELECT 1 FROM measurement_scale ms WHERE ms.id = ifb.scale_id);

-- Beneficiary without office (informational, not an error)
SELECT 'beneficiaries_without_office' AS check_name,
       COUNT(*) AS count
FROM beneficiary WHERE office_id IS NULL AND soft_delete = false;

-- Spot-check: pick the first beneficiary that has form assignments and verify
-- their assignment + response both exist and values is non-null
SELECT 'spot_check_forms' AS check_name,
       bfa.id             AS assignment_id,
       bfa.beneficiary_id,
       bfa.form_status,
       fr.id              AS response_id,
       CASE WHEN fr.values IS NOT NULL THEN 'OK' ELSE 'MISSING' END AS values_present
FROM beneficiary_form_assignment bfa
JOIN form_response fr ON fr.record_id = bfa.id
                     AND fr.record_model = 'beneficiary_form_assignment'
ORDER BY bfa.assigned_at
LIMIT 3;

\echo '==================================='
\echo 'ETL complete.'
