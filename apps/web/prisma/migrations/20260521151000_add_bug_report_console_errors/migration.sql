-- GA10 Bug Reporter AI: capture browser console errors at submission time.
-- The `console_errors` column stores a JSONB array of up to 20 entries (the
-- `useConsoleCapture` rolling buffer cap). Each entry is
-- { type, message, stack, timestamp }.
ALTER TABLE "bug_report"
  ADD COLUMN "console_errors" JSONB NOT NULL DEFAULT '[]'::jsonb;
