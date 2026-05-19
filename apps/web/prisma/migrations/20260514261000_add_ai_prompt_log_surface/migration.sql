-- ai_prompt_log.surface — discriminator for the call origin.
-- Existing rows are backfilled to 'web' (the historical implicit value);
-- new MCP-runtime tool calls write 'mcp-runtime' so dashboards can attribute
-- spend per surface.

ALTER TABLE "ai_prompt_log"
  ADD COLUMN IF NOT EXISTS "surface" VARCHAR(30) NOT NULL DEFAULT 'web';

CREATE INDEX IF NOT EXISTS "ai_prompt_log_surface_idx"
  ON "ai_prompt_log"("surface");
