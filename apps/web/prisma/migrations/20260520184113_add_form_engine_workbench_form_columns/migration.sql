-- AlterTable: add `columns` JSONB to form_engine_workbench_form.
-- Stores user-defined table columns ({ id, name, type, linkedFieldKeys }[]).
-- Existing rows backfill to '[]' via the column default.

ALTER TABLE "form_engine_workbench_form"
  ADD COLUMN "columns" JSONB NOT NULL DEFAULT '[]'::jsonb;
