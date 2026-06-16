CRIT-1: rename user_login_log.jwt_token to jti and shrink to VARCHAR(64).

The old column stored the raw JWT in @db.Text, which is a security finding
(raw tokens in a queryable, exportable table). We now store only the JTI
(unique token identifier, 32-char random UUID from the JWT lib) so the
column can no longer be used to replay a session.

Existing rows cannot be back-mapped to a JTI (the raw token is not
re-derivable), so the backfill NULLs them. Historical rows remain
identifiable by user_id + created_at for audit purposes.
