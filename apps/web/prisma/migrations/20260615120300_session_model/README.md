# AUTH-005 — `session` model

Adds the `session` aggregate table that gives admins a single visible row per
active session (one row per refresh-token rotation family for staff, or one
row per login for the stateless portal).

## Schema

- `familyId` is the join key against `refresh_token.familyId` for staff
  flows; portal flows mint a server-side `familyId` at login and carry it
  in the portal JWT so logout can find the row to revoke.
- `kind` (`SessionKind` enum: `STAFF | PORTAL`) separates the two cohorts
  in the admin viewer.
- `userId` / `beneficiaryId` are nullable with `ON DELETE SET NULL` — the
  row must survive the user/beneficiary being purged (forensic trail).
- `ipHash` is SHA-256 hex truncated to 64 chars (matches `refresh_token`).
- `userAgent` capped at 500 chars to match the underlying table.

## Indices

- `session_family_id_key` — UNIQUE 1:1 with the rotation family.
- `session_user_id_idx` / `session_beneficiary_id_idx` — single-tenant lookup.
- `session_kind_last_seen_at_idx` — admin listing default sort.
- `session_revoked_at_idx` — retention sweeper.

## Touch points (created in the same PR)

- `apps/web/src/server/repositories/session.repository.ts` — list / upsert /
  revoke primitives (one file per Prisma model).
- `apps/web/src/server/services/session.service.ts` — `recordSessionRefresh`,
  `listActiveSessionsService`, `revokeSessionService`. ACL-gated: admins
  can list/revoke any session; users can only see/revoke their own.
- `apps/web/src/server/services/auth-refresh.service.ts` — wires
  `recordSessionRefresh` into `generateRefreshToken` (login + signup) and
  `rotateRefreshToken` (every silent refresh bumps `lastSeenAt`).
- `apps/web/src/server/services/portal-auth.service.ts` — mints a familyId
  at portal login, stamps the session row, and revokes it on logout.
- `apps/web/src/server/auth/portal-jwt.ts` — adds `familyId` to portal JWT
  claims so logout can find the row.
- `apps/web/src/app/api/admin/logs/sessions/route.ts` — admin list/revoke
  (`log:*` read + `user:*` write via Casbin).
- `apps/web/src/app/api/portal/security/sessions/route.ts` + `[id]/route.ts`
  — beneficiary self-service list / revoke (placeholders filled in).
- `apps/web/src/app/(dashboard)/admin/logs/` — new "Active sessions" tab
  with revoke action.

## Behaviour

- On staff `generateRefreshToken` (login/signup): a brand-new `familyId`
  is generated and a matching `session` row is inserted in the same
  transaction.
- On staff `rotateRefreshToken`: the matching `session.lastSeenAt` is
  bumped (UPSERT) so the admin viewer shows the *most recent* activity
  on each device.
- On portal `login`: a brand-new `familyId` is generated, the `session`
  row is inserted, and the `familyId` is added to the JWT claims.
- On portal `logout`: the `familyId` from the JWT is used to mark the
  session revoked (no real token to revoke — portal is stateless JWT).
- Admin revoke: marks the `session` row revoked and cascade-revokes the
  `refresh_token` family (staff only; portal is a no-op on the family).
