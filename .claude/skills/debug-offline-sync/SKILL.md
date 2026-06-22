---
name: debug-offline-sync
description: "Use when diagnosing the offline sync state of a single user (and optional device) — pending mutations, Dexie tables, OPFS files, serwist SW registration, last successful sync timestamp. Triggers on 'why isn't this user syncing?', 'offline queue stuck', 'pending mutations piling up', 'OPFS full', 'service worker not registering', 'debug offline-first state'. Specific to Gallium: read-only by default, the source of truth is Dexie 4 + OPFS in the browser AND a Postgres mirror in `sync_mutation`; the admin replay lives in the staff admin UI under the `replay-mutations` SyncManager tag, never auto-replayed."
---

# Debug Offline Sync

## When to Use

- A user reports missing data, stale UI, or "my notes didn't save."
- Operations sees pending-mutations counter climbing for a tenant.
- After a deploy — verify serwist SW is registered and the background-sync tag is wired.
- Before/after a forced cache clear — confirm what's about to be lost.
- Skip when the issue is a single feature bug (use the feature's own skill); this skill is for the offline substrate.

## Inputs

- `userId` (required).
- `deviceId` (optional — narrows to one device; without it, all devices of the user are summarised).
- Symptom description (one line; e.g. "pending count stuck at 47 for 6h").
- Whether the user has confirmed they're online (curl/ping result).
- The Postgres mirror table (`sync_mutation`) is the source of truth on the server; Dexie + OPFS are the client truth.

## Output

- One-page markdown report with: counts, last-sync timestamp, oldest pending mutation id, OPFS total bytes, list of failing mutations with `lastError`, and a one-line suggested fix.
- Optional JSON dump at `/tmp/opencode/sync-<userId>-<deviceId?>.json` for diffing.
- **No state mutation by default.** A replay only runs after explicit user confirmation; the action is delegated to the admin UI (`/admin/sync/replay`), not the skill.

## Workflow

1. **Sanity check** — confirm Postgres is reachable and the `sync_mutation` mirror exists:
   ```bash
   docker exec ga10-postgres psql -U ga10 -d ga10 -c "\d sync_mutation"
   ```
2. **Server-side mirror** (admin-only SQL — never paste raw content back to the user; PII):
   ```sql
   SELECT id, kind, status, attempts, last_error, created_at, last_attempt_at
   FROM sync_mutation
   WHERE user_id = $1
   ORDER BY created_at DESC
   LIMIT 200;
   ```
   Tally by `status`: `pending`, `in_flight`, `failed`, `replayed`, `discarded`.
3. **Browser-side — Dexie** (run from the staff admin console at `/admin/sync/<userId>`, NEVER paste this into public pages):
   ```ts
   const db = await import('@/lib/dexie/db');
   const counts = {
     beneficiaries: await db.beneficiaries.count(),
     pendingMutations: await db.pendingMutations.count(),
     blobs: await db.blobs.count(),
   };
   const oldest = await db.pendingMutations.orderBy('createdAt').first();
   ```
4. **Browser-side — OPFS** (Origin Private File System):
   ```ts
   const root = await navigator.storage.getDirectory();
   let totalBytes = 0; const files: { name: string; size: number }[] = [];
   for await (const [name, h] of root.entries()) {
     if (h.kind === 'file') { const f = await h.getFile(); totalBytes += f.size; files.push({ name, size: f.size }); }
   }
   ```
   Compare `totalBytes` to `await navigator.storage.estimate()` quota.
5. **Service worker** — verify serwist registration + last sync timestamp:
   ```ts
   const reg = await navigator.serviceWorker.getRegistration();
   const lastSync = await (await fetch('/api/sync/last-event?userId=...', { credentials: 'include' })).json();
   ```
   Confirm the `replay-mutations` Background Sync tag is registered: `await reg.sync?.tags?.() // includes 'replay-mutations'`.
6. **Network** — last N mutations (`ORDER BY last_attempt_at DESC LIMIT 20`): did they all succeed? Are the same 5 id repeating? Stuck-id pattern ⇒ usually a 422/409 from the server that the client treats as retriable.
7. **Compose the report**:
   ```md
   # Sync report — user <id> (device <id>)
   Server mirror
   - pending: 47, in_flight: 0, failed: 12, replayed: 3
   - oldest pending: 2026-06-22T07:11:02Z (id m_…)
   Client (Dexie)
   - beneficiaries: 124, pendingMutations: 47, blobs: 38
   OPFS
   - totalBytes: 412 MB / quota 2 GB
   - largest files: receipts/2026-05-04-… (180 MB), …
   Service worker
   - registered: yes, active: yes
   - replay-mutations tag: registered
   - last sync event: 2026-06-22T08:14:00Z (47 min ago)
   Failing mutations
   - m_… kind=note.update attempts=8 last_error=HTTP 422 schema_mismatch
   - m_… kind=beneficiary.update attempts=6 last_error=HTTP 409 stale_version
   Suggested fix
   - 12 failing mutations need a one-time schema migration → run admin replay with forceApplySchemaFix=true after patch lands.
   ```
8. **Pick a fix path** (present options, never auto-execute):
   - **Replay** — open the admin UI `/admin/sync/replay?userId=…&tag=replay-mutations`. Requires the user's explicit click.
   - **Clear cache** — only after the user has exported. `/admin/sync/<userId>/wipe` (DESTRUCTIVE — confirm twice).
   - **Re-register SW** — `navigator.serviceWorker.getRegistration().then(r => r?.unregister())` then reload. Use only when SW is wedged (not when the queue is just empty).

## Project Conventions

- **Read-only by default** — this skill MUST NOT mutate state. Any replay/clear/wipe goes through the staff admin UI; the user clicks.
- **PII policy** — beneficiary names, DNIs, phone numbers never appear in the report. Use IDs (`b_123`, `m_456`) only.
- **`sync_mutation` is the server truth** — Dexie is the client truth. Discrepancies are normal during a sync; only flag if the server mirror is empty AND the client has pending.
- **`replay-mutations` tag** — owned by serwist's Background Sync plugin (`apps/web/src/app/sw.ts`). The admin UI uses the SyncManager API; do not bypass it with manual `fetch` retries.
- **OPFS shim** — `apps/web/src/lib/dexie/opfs.ts` is the only sanctioned way to touch OPFS. Direct `navigator.storage.getDirectory()` in app code is a code-review reject.
- **Stuck-mutation heuristic** — `attempts > 5` AND `last_error` is the same string as 3 attempts ago ⇒ a deterministic bug, not a transient retry; do NOT loop the replay.
- **i18n** — admin UI strings are in `apps/web/messages/<lang>.json` under `admin.sync.*`.
- **Quarantine** — mutations that fail with a `422` go to `status='quarantine'` after admin review, never auto-retried.

## Reference

- Dexie schema: `apps/web/src/lib/dexie/db.ts` (canonical tables).
- OPFS shim: `apps/web/src/lib/dexie/opfs.ts`.
- Service worker: `apps/web/src/app/sw.ts` (serwist config + `replay-mutations` tag).
- Background Sync plugin: `apps/web/src/lib/sync/background-sync.ts`.
- Server mirror: `prisma/schema.prisma` → `model SyncMutation`.
- Admin UI: `apps/web/src/app/(staff)/admin/sync/` (replay + wipe views).
- ADR: `docs/adr/0012-offline-first.md` (sync protocol), `docs/adr/0031-opfs-quota.md` (storage budget).
- Dexie skill: `.agents/skills/dexie-offline/SKILL.md`.
- serwist skill: `.agents/skills/serwist-pwa/SKILL.md`.
