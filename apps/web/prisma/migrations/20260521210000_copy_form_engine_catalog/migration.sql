-- REQ-20: data migration — copy form_engine_catalog rows into `catalog` as
-- project-scoped catalogs. Idempotent via `ON CONFLICT (code) DO NOTHING`.
-- A second migration drops `form_engine_catalog` once this copy is verified
-- in every environment.
--
-- Each form_engine_catalog row becomes one `catalog` row + N `catalog_item`
-- rows extracted from its `options` JSON array `[{ value, label, uid? }, …]`.
-- The synthetic code is `fec_<id-slice>` to keep it unique against legacy
-- catalog codes; the original id is preserved on the catalog row so cross
-- references (form_engine_workbench_form.choiceListMeta) can be resolved.

INSERT INTO catalog (id, code, name, description, scope, project_id, soft_delete, updated_at)
SELECT
  fec.id,
  'fec_' || substring(fec.id from 1 for 8) as code,
  fec.name,
  COALESCE(fec.description, '') as description,
  'project' as scope,
  fec.project_id,
  false as soft_delete,
  EXTRACT(EPOCH FROM NOW()) * 1000 as updated_at
FROM form_engine_catalog fec
ON CONFLICT (id) DO NOTHING;

-- Expand each row's `options` JSON array into `catalog_item` rows.
-- Uses jsonb_array_elements to fan out; `value` becomes the catalog_item code,
-- `label` becomes the catalog_item label, `uid` (if present) is preserved
-- inside `object_field` so the hybrid `{uid, code}` encoding stays intact for
-- existing form responses.
INSERT INTO catalog_item (id, catalog_id, code, label, sort_order, active, soft_delete, object_field, updated_at)
SELECT
  gen_random_uuid()::text as id,
  fec.id as catalog_id,
  COALESCE(opt->>'value', opt->>'uid', '') as code,
  COALESCE(opt->>'label', opt->>'value', '') as label,
  row_number() OVER (PARTITION BY fec.id ORDER BY (ord_index)) - 1 as sort_order,
  true as active,
  false as soft_delete,
  CASE WHEN opt->>'uid' IS NOT NULL THEN jsonb_build_object('uid', opt->>'uid') ELSE NULL END as object_field,
  EXTRACT(EPOCH FROM NOW()) * 1000 as updated_at
FROM form_engine_catalog fec
CROSS JOIN LATERAL jsonb_array_elements(
  CASE jsonb_typeof(fec.options::jsonb)
    WHEN 'array' THEN fec.options::jsonb
    ELSE '[]'::jsonb
  END
) WITH ORDINALITY AS o(opt, ord_index)
WHERE COALESCE(opt->>'value', opt->>'uid', '') <> ''
ON CONFLICT (catalog_id, code) DO NOTHING;
