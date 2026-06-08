# CI/CD — Gallium ga10

> Full reference for the GitHub Actions deploy pipeline. Read this before modifying `.github/workflows/deploy.yml`, `ecosystem.config.js`, or anything that touches the production server.

---

## 1. Overview — Zinc pattern

Gallium uses a **zinc pattern** deployment: a single generic runtime Docker image (`gallium-runtime`) is shared by all clients. Client-specific code and secrets are injected at deploy time, not baked into the image.

```
GitHub push to master
  └── CI runner (ubuntu-latest)
        ├── pnpm install (workspace)
        ├── prisma generate
        ├── pnpm --filter @ga10/mcp-runtime build
        ├── pnpm --filter @ga10/web build   ← NEXT_PUBLIC_* baked here
        ├── tar+gzip artifact (no node_modules)
        └── SCP → host 185.182.186.120:22
              └── docker cp → ga10-runtime-1:/repo
                    ├── pnpm install --frozen-lockfile (inside container)
                    ├── prisma generate (inside container)
                    ├── prisma migrate deploy (inside container)
                    └── pm2 startOrRestart ecosystem.config.js --update-env
```

---

## 2. Topology

| Component | Location | Notes |
|---|---|---|
| **Runtime container** | `ga10-runtime-1` | Alpine-based; runs both Next.js web (PM2 id 0) and worker (PM2 id 2) |
| **Container network** | `ga10_internal` | IP `192.168.128.7`, alias `runtime` |
| **Web port** | `3000` | Docker-network-only; NPM forwards `ga10.tutator.dev → runtime:3000` |
| **Worker port** | `4400` | Docker-network-only; NPM forwards `/ws → runtime:4400` |
| **Host SSH** | `root@185.182.186.120:22` | Has `docker` binary; CI uses this |
| **Container SSH** | `185.182.186.120:2222` | Does NOT have `docker`; do not use from CI |
| **NPM (nginx-proxy-manager)** | Separate container | Owns ports 80/443; proxy host ID 53 for `ga10.tutator.dev` |

---

## 3. Pipeline steps (numbered)

Steps correspond to the job in `.github/workflows/deploy.yml`:

| # | Step | Key command | Notes |
|---|---|---|---|
| 1 | Checkout | `actions/checkout@v4` | |
| 2 | Setup pnpm | `pnpm/action-setup@v4` version `9.15.0` | Version pinned to match `packageManager` field |
| 3 | Setup Node | `actions/setup-node@v4` node `22` | |
| 4 | Install deps | `pnpm install --frozen-lockfile` | |
| 5 | Prisma generate | `prisma generate` | Required before mcp-runtime build (types depend on it) |
| 6 | Build mcp-runtime | `pnpm --filter @ga10/mcp-runtime build` | Worker imports types from dist |
| 7 | Build Next.js | `pnpm --filter @ga10/web build` | `NEXT_PUBLIC_*` injected from secrets here |
| 8 | Package artifacts | `tar -czf ga10-deploy.tar.gz` | Source + build output; no `node_modules` |
| 9 | Setup SSH key | `echo "$DEPLOY_SSH_KEY" > ~/.ssh/deploy_key` | |
| 10 | SCP to host | `scp -P 22` → `/tmp/ga10-deploy.tar.gz` | Extract on host to `/tmp/ga10-stage` |
| 11 | Deploy | `docker cp + docker exec` via SSH | pnpm install → prisma generate → prisma migrate → pm2 restart |
| 12 | Health check | `curl /api/health` | 10 retries, 5 s delay |

---

## 4. GitHub Secrets

All secrets live under **TutatorDev/gallium-10 → Settings → Secrets → Actions**.

| Secret | Value / example | Build-time or runtime? | Notes |
|---|---|---|---|
| `DEPLOY_HOST` | `185.182.186.120` | runtime (CI only) | Target server IP |
| `DEPLOY_SSH_KEY` | PEM private key | runtime (CI only) | Matches `SSH_AUTHORIZED_KEY` env var in container |
| `NEXT_PUBLIC_APP_URL` | `https://ga10.tutator.dev` | **build-time** | Baked into Next.js bundle |
| `NEXT_PUBLIC_WS_URL` | `wss://ga10.tutator.dev/ws` | **build-time** | Baked into Next.js bundle |
| `DATABASE_URL` | `postgresql://ga10:<pass>@postgres:5432/ga10` | runtime (CI only) | Passed as env to `prisma migrate deploy` only; actual runtime DB URL comes from `/run/env/app.env` |

---

## 5. ⚠️ NEXT_PUBLIC_* are build-time — not runtime

`NEXT_PUBLIC_*` variables are **baked into the JavaScript bundle** during `next build`. They are read from process environment at build time (step 7 above), not at container startup.

**Consequences:**
- Changing `/home/docker/ga10/backend/.env` on the server does NOT change `NEXT_PUBLIC_*` values.
- Changing server environment variables does NOT change `NEXT_PUBLIC_*` values.
- To change a `NEXT_PUBLIC_*` value, you must:
  1. Update the GitHub secret: `gh secret set NEXT_PUBLIC_WS_URL --body "wss://new-value" --repo TutatorDev/gallium-10`
  2. Push a commit to `master` to trigger a rebuild.

**To add a new `NEXT_PUBLIC_*` variable:**
1. Add the GitHub secret (step above).
2. Add it to the `env:` block in the "Build Next.js" step of `.github/workflows/deploy.yml`.
3. Push to `master`.

---

## 6. Server `.env` file and the bind-mount inode gotcha

### File locations

| Path | Description |
|---|---|
| `/home/docker/ga10/backend/.env` | Canonical secrets file on the **host** |
| `/run/env/app.env` | Bind-mounted read-only inside `ga10-runtime-1` |

The bind mount is declared in `docker-compose.portainer.yml`:
```yaml
volumes:
  - /home/docker/ga10/backend/.env:/run/env/app.env:ro
```

### ⚠️ Never use `sed -i` on a bind-mounted file

`sed -i` replaces the file by creating a new inode. The container's bind mount keeps the old inode and sees the old content until the container restarts.

**Safe way to edit the `.env` in-place (preserves inode):**
```python
python3 - <<'EOF'
with open('/home/docker/ga10/backend/.env', 'r+') as f:
    content = f.read()
    new_content = content.replace('OLD_VALUE', 'NEW_VALUE')
    f.seek(0)
    f.write(new_content)
    f.truncate()
EOF
```

After editing the `.env`, restart the container to pick up changes:
```bash
docker restart ga10-runtime-1
```

---

## 7. ⚠️ `&` in URLs must be quoted in `.env`

Connection strings like `DATABASE_URL` often contain `?pgbouncer=true&statement_cache_size=0`.

When the container sources `.env` with `set -a && . /run/env/app.env`, an unquoted `&` causes the shell to background the current line. The variable is never set, or is set incorrectly.

**Correct format in `.env`:**
```
DATABASE_URL="postgresql://ga10:pass@postgres:5432/ga10?pgbouncer=true&statement_cache_size=0"
```

---

## 8. PM2 + environment variables in `docker exec`

`docker exec` does NOT source `/etc/environment`, `.profile`, or `/run/env/app.env` automatically. Environment variables are not available to PM2 unless you source them explicitly in the same shell invocation.

**Pattern used in `deploy.yml`:**
```sh
docker exec ga10-runtime-1 sh -c "
  set -a
  [ -f /run/env/app.env ] && . /run/env/app.env
  set +a
  cd /repo && pm2 startOrRestart ecosystem.config.js --update-env
"
```

The `--update-env` flag tells PM2 to propagate the current shell environment to the running processes.

---

## 9. Worker configuration (tsx + PM2)

The worker is TypeScript-first and uses `tsx` as a loader. `tsx` ships as a shell script, not a Node binary — PM2 cannot execute it directly with `interpreter: 'node'`.

**Solution in `ecosystem.config.js`:**
```js
{
  name: 'ga10-worker',
  script: 'apps/worker/src/index.ts',
  interpreter: 'node',
  interpreter_args: '--import /repo/apps/worker/node_modules/tsx/dist/esm/index.cjs',
  // ...
}
```

This loads the tsx ESM transformer as a Node `--import` hook before the script runs.

**Also required in `apps/worker/package.json`:**
```json
{
  "dependencies": {
    "@ga10/shared": "workspace:*"
  }
}
```

pnpm does not always hoist `@ga10/shared` to the root `node_modules`. The worker must declare it explicitly so it is available at `apps/worker/node_modules/@ga10/shared`.

---

## 10. NPM (nginx-proxy-manager) configuration

nginx is NOT in the ga10 stack. Port 80/443 are owned by **nginx-proxy-manager** (NPM), running in a separate Portainer stack.

### Proxy host 53 — `ga10.tutator.dev`

| Setting | Value |
|---|---|
| Domain | `ga10.tutator.dev` |
| Forward host | `runtime` (Docker network alias) |
| Forward port | `3000` |
| SSL | Let's Encrypt, auto-renew |

### WebSocket routing for `/ws`

The worker WebSocket server listens on `:4400/ws`. NPM does not support per-path routing natively, so a **custom location block** is used.

File: `/data/nginx/custom/server_proxy.conf` inside the NPM container
(host path: `/var/lib/docker/volumes/nginx-proxy-manager-data/_data/nginx/custom/server_proxy.conf`)

```nginx
location /ws {
    proxy_pass http://runtime:4400;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_cache_bypass $http_upgrade;
}
```

This file is **included by all generated proxy configs** and survives NPM regeneration. It is the correct durable place for the `/ws` route.

> The generated per-host config lives at `/data/nginx/proxy_host/53.conf` and will be overwritten by NPM on any UI change — do not patch it directly.

---

## 11. Manual deploy

To trigger a deploy without a code change:
```bash
git commit --allow-empty -m "chore: trigger deploy" && git push origin master
```

---

## 12. How to add a new GitHub secret

```bash
gh secret set SECRET_NAME --body "secret-value" --repo TutatorDev/gallium-10
```

Then push to `master` to trigger a deploy that uses the new value.

---

## 13. Key files

| File | Location | Purpose |
|---|---|---|
| Deploy workflow | `.github/workflows/deploy.yml` | Full CI/CD pipeline definition |
| PM2 config | `ecosystem.config.js` (repo root) | App definitions for `ga10-web` (id 0) and `ga10-worker` (id 2) |
| Worker package | `apps/worker/package.json` | Must declare `@ga10/shared: workspace:*` |
| Shared exports | `packages/shared/package.json` | `exports` map must include all paths worker imports |
| Portainer stack | `docker-compose.portainer.yml` | Zinc runtime image + bind mount declaration |
| Host `.env` | `/home/docker/ga10/backend/.env` | Production secrets on host (never commit) |
| Container `.env` | `/run/env/app.env` (inside container) | Bind-mounted read-only from host |
| NPM custom nginx | `/data/nginx/custom/server_proxy.conf` (NPM container) | Persistent `/ws` WebSocket location block |
| NPM SQLite DB | `/data/database.sqlite` (NPM container) | Proxy host config; proxy_host id=53 |

---

## 14. Known issues / follow-up

| Issue | Severity | Notes |
|---|---|---|
| Redis `allkeys-lru` eviction policy | Low | Worker logs a warning on startup. Should be `noeviction` for BullMQ. Change with `redis-cli CONFIG SET maxmemory-policy noeviction` on the Redis host. |
| No automated rollback | Medium | A failed deploy does not revert the previous version. Rollback: `git revert HEAD && git push origin master`. |
| Single container for web + worker | Medium | Both processes share the same PM2 supervisor. A worker crash does not affect the web process (separate PM2 entries), but a container crash kills both. |

---

## 15. Pending migrations

Migrations queued for the next deploy (run automatically by `prisma migrate deploy` at step 11):

| Migration | What it does | Deploy impact |
|---|---|---|
| `20260605233804_unified_import_v2` | Adds Import v2 columns to `data_import_batch` / `data_import_row`, new `data_import_template` table, `import_batch_id` columns on `entity_audit_log` / `entity_version_log`, and the `_upsertKey` backfill. | Adds ~14 columns, 1 new table, 5 new indexes. Backfill is two `UPDATE` statements scoped to the `mapping` JSON. All statements are idempotent. No data loss; the address-book legacy rows keep their original meaning. |
