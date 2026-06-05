-- CONFL-001: widen entity_audit_log.operation 20 -> 30 chars so the dotted
-- sync operation 'sync.conflict.resolve' (21 chars) fits without truncation.
ALTER TABLE "entity_audit_log" ALTER COLUMN "operation" TYPE VARCHAR(30);
