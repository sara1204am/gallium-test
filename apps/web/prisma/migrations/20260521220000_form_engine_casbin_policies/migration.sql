-- REQ-26 / REQ-21: seed Casbin policies for the Form Engine runtime.
--
-- Two orthogonal layers:
--   L1 - form access (Casbin).  Subject: role; Object: form scope; Action.
--   L2 - response visibility.   Enforced in repositories via recordId filter.
--
-- Idempotent via a (ptype, v0, v1, v2) duplicate guard. `casbin_rule.id` is
-- autoincrement so we don't supply it.

INSERT INTO casbin_rule (ptype, v0, v1, v2)
SELECT v.ptype, v.v0, v.v1, v.v2
FROM (VALUES
  ('p', 'role:admin',       'form:*',             '*'),
  ('p', 'role:editor',      'form:*',             'read'),
  ('p', 'role:editor',      'form:beneficiary:*', 'write'),
  ('p', 'role:viewer',      'form:*',             'read'),
  ('p', 'role:beneficiary', 'form:self:assigned', 'read'),
  ('p', 'role:beneficiary', 'form:self:assigned', 'write')
) AS v(ptype, v0, v1, v2)
WHERE NOT EXISTS (
  SELECT 1 FROM casbin_rule r
   WHERE r.ptype = v.ptype
     AND r.v0    = v.v0
     AND r.v1    = v.v1
     AND r.v2    = v.v2
);
