# k6 load tests — Tier 3 Wave 8

Three smoke scripts that exercise the perf-critical paths flagged in
`TIER_DELIVERABLES.md` §Performance and §"Tier 3 cutover":

| Script | Gate (from TIER_DELIVERABLES) | What it does |
|---|---|---|
| `load-beneficiary.js` | p95 ≤ 200 ms for `GET /api/beneficiaries` under 50 concurrent | Constant-vus 50 / 30s |
| `load-top20.js` | p95 ≤ 200 ms across the 20 hottest endpoints | Ramps 0→50→0 across the route set |
| `load-ws.js` | WS round-trip p95 < 200 ms | Opens 50 WS clients, pings every 1s |

## Prerequisites

- `k6` installed locally: `brew install k6` or `docker run grafana/k6`.
- Local stack up: `docker compose up -d` + `pnpm dev` + `pnpm --filter @ga10/worker dev`.
- Auth cookie token. Get one:

  ```bash
  TOKEN=$(curl -si -X POST http://localhost:3000/api/auth/login \
    -H 'Content-Type: application/json' \
    -d '{"email":"admin@ga10.local","password":"Admin123!Admin"}' \
    | grep -i 'set-cookie: ga10_token' \
    | sed 's/.*ga10_token=\([^;]*\).*/\1/')
  ```

## Run

```bash
k6 run --env BASE_URL=http://localhost:3000 --env AUTH_TOKEN="$TOKEN" scripts/k6/load-beneficiary.js
k6 run --env BASE_URL=http://localhost:3000 --env AUTH_TOKEN="$TOKEN" scripts/k6/load-top20.js
k6 run --env BASE_URL=http://localhost:4400 --env AUTH_TOKEN="$TOKEN" scripts/k6/load-ws.js
```

## Baseline

Pre-MVP: no production server exists yet, so the absolute baseline is local-dev only. Record the numbers below as they're captured. Three columns to track:

```
| Run date | Endpoint            | Avg ms | p95 ms | p99 ms | Error rate |
|----------|---------------------|--------|--------|--------|------------|
| TBD      | GET /api/beneficiaries | …    | …      | …      | …          |
```

The Wave 8 cutover acceptance check is to publish at least one row per script, taken on the prod-like host, before NGINX flips to 100% Next.js.

## CI gating

When the production host exists and stable baselines are captured, wire the scripts into a nightly GitHub Actions workflow that fails the build if p95 regresses by >20% week-over-week. The workflow file lands as `.github/workflows/perf-nightly.yml` (deferred until post-cutover).
