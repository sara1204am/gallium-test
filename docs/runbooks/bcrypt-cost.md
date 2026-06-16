# Runbook — bcrypt cost factor

> Status: **active**. Review after every hardware-class change on the
> production node(s). Owner: platform / SRE.

This runbook documents how to pick the right bcrypt cost factor for the
Gallium production deployment, how to measure it, and the threshold
table that tells you when to bump cost up or down.

---

## TL;DR

1. Measure: `node scripts/measure-bcrypt.cjs` (shipped in this runbook
   below) on the production node(s) — same Node version, same CPU class.
2. Compare the average to the threshold table:
   - **< 100 ms per hash** at the current cost → consider bumping
     cost up by 1 (faster hardware than expected).
   - **100–300 ms per hash** → sweet spot. Keep the current cost.
   - **> 500 ms per hash** → login latency is at risk. Drop cost by 1
     (next migration) and re-measure.
3. Decision is a code change (`BCRYPT_COST` constant in
   `apps/web/src/server/services/{auth,password-reset,invite,
   portal-auth,passkey-recovery}.service.ts` + matching `bcryptjs.hash`
   call sites). The current value is `12`; the design target is **cost
     13 once a re-measure confirms < 200 ms headroom on prod hardware**.

## Why cost 12 (today)

We chose `12` in 2025-12 as a balance between brute-force resistance
and login latency. Per OWASP 2024 guidance, anything `>= 10` is
acceptable, but `12` is the historical de-facto default and keeps us
inside the "comfortable" latency band for 2 vCPU containers.

## The package: `bcryptjs` (not native `bcrypt`)

The web app uses **`bcryptjs`** (pure JavaScript, no native build
step) — see `apps/web/package.json:57` and
`apps/web/src/server/services/auth.service.ts:4`. This was a deliberate
choice at scaffold time to avoid the native `node-gyp` toolchain in CI
and the Alpine/musl image rebuild on every Node version bump.

**Important consequence for measurement:** `bcryptjs` is **~30 % of the
throughput of native `bcrypt`** on the same hardware (it is a pure-JS
implementation of the bcrypt algorithm; native `bcrypt` is a thin
binding around the C reference implementation). The threshold values
in this runbook are calibrated for **`bcryptjs`** specifically. If we
ever migrate to native `bcrypt`, the thresholds need to be
re-anchored (a cost-12 native `bcrypt` will be faster than a cost-12
`bcryptjs`, so the same wall-clock target means a higher cost factor).

The `verify-sw.ts` postbuild script does NOT use `bcrypt`; the
runtime auth path is the only place it matters.

## Measurement script

Save as `scripts/measure-bcrypt.cjs` (does not need `dotenv` — bcrypt
is the only dependency, already installed):

```js
// scripts/measure-bcrypt.cjs
// Measures bcryptjs hash latency on the current hardware.
// Usage: node scripts/measure-bcrypt.cjs [cost]
//   default cost = 12
const bcrypt = require('bcryptjs');

const cost = Number(process.argv[2] ?? 12);
const ROUNDS = 5;

(async () => {
  console.log(`bcryptjs@${require('bcryptjs/package.json').version} on Node ${process.version}`);
  console.log(`platform=${process.platform} arch=${process.arch}`);
  console.log(`cost=${cost}, hashing ${ROUNDS} unique passwords…`);

  const t0 = process.hrtime.bigint();
  const samples = [];
  for (let i = 0; i < ROUNDS; i++) {
    const r0 = process.hrtime.bigint();
    await bcrypt.hash(`probe-${i}-${Math.random()}`, cost);
    const r1 = process.hrtime.bigint();
    samples.push(Number(r1 - r0) / 1_000_000);
  }
  const t1 = process.hrtime.bigint();
  const totalMs = Number(t1 - t0) / 1_000_000;

  samples.sort((a, b) => a - b);
  const median = samples[Math.floor(samples.length / 2)];
  const p95 = samples[Math.floor(samples.length * 0.95)];

  console.log(JSON.stringify({
    cost,
    rounds: ROUNDS,
    totalMs: Math.round(totalMs),
    medianMs: +median.toFixed(2),
    p95Ms: +p95.toFixed(2),
    minMs: +samples[0].toFixed(2),
    maxMs: +samples[samples.length - 1].toFixed(2),
  }, null, 2));
})();
```

## Threshold table (calibrated for `bcryptjs`)

| Median cost-12 hash | Action                                                            |
|---------------------|-------------------------------------------------------------------|
| < 100 ms            | **Bump cost → 13** (in next sprint). Faster hardware than expected. |
| 100–300 ms          | **Stay at 12.** Sweet spot. Re-measure quarterly.                 |
| 300–500 ms          | **Watch.** Log into #ops-platform; consider cost 13 only if the p95 login latency in Grafana is < 600 ms. |
| > 500 ms            | **Drop cost → 11** (in next sprint). Login latency is at risk.     |

> Native `bcrypt` thresholds (for reference, do not apply here): < 50
> ms = bump, 50–150 ms = stay, 150–250 ms = watch, > 250 ms = drop.

## One-shot inline measurement (no script)

If the script is not yet committed, run this from the repo root
(expects `bcryptjs` to be installed — it is, transitively via
`apps/web`):

```bash
node -e "
  const bcrypt = require('bcryptjs');
  const t = () => process.hrtime.bigint();
  const n = 5; let samples = [];
  (async () => {
    for (let i = 0; i < n; i++) {
      const a = t();
      await bcrypt.hash('probe-' + i + '-' + Math.random(), 12);
      samples.push(Number(t() - a) / 1e6);
    }
    samples.sort((a,b)=>a-b);
    console.log(JSON.stringify({ medianMs: +samples[2].toFixed(2), minMs: +samples[0].toFixed(2), maxMs: +samples[4].toFixed(2) }));
  })();
"
```

## All `bcrypt` / `bcryptjs` call sites in the web app

The cost factor is hardcoded at each call site (no env override —
intentional, so an operator cannot accidentally weaken auth by
deploying with a low env). When you change cost, edit all of:

- `apps/web/src/server/services/auth.service.ts:184` — `bcrypt.hash(input.password, 12)` (signup)
- `apps/web/src/server/services/password-reset.service.ts:53` — `bcrypt.hash(newPassword, 12)` (reset)
- `apps/web/src/server/services/invite.service.ts:80` — `bcrypt.hash(data.password, 12)` (accept invite)
- `apps/web/src/server/services/portal-auth.service.ts:60,204,248,371,395` — `BCRYPT_COST = 12` constant; used in 5 `bcrypt.hash(...)` calls
- `apps/web/src/server/services/passkey-recovery.service.ts` — uses `bcrypt.hash(c, 12)` indirectly via `auth/recovery.ts:46` (`hashRecoveryCodes`)
- `apps/web/src/server/auth/recovery.ts:46` — `bcrypt.hash(c, 12)` (recovery codes)

A grep for `bcrypt.hash(.*, \d+)` and `bcrypt.hash(.*, BCRYPT_COST)`
should find them all.

## Change procedure

1. Run the measurement script on a prod-shaped node. Record output in
   this runbook's "History" section below.
2. If the threshold table says bump/drop, open a PR that:
   - Updates each call site listed above.
   - Updates the migration seed if any `BCRYPT_COST` lives in a
     `system_setting` (it does not, today — costs are code-only).
   - Re-runs the measurement script and pastes the new numbers in
     the PR description.
3. After deploy, watch the `auth_login_duration_seconds` p95
   dashboard for 48 h. If it regresses > 100 ms, revert.

## History

| Date       | Cost | Median (ms) | Hardware / node             | Operator | Action taken            |
|------------|------|-------------|------------------------------|----------|-------------------------|
| 2025-12-01 |  12  | (baseline)  | scaffold, 2 vCPU shared      | initial  | chose 12                |
| 2026-06-15 |  12  | TBD         | re-measure on prod node      | MIN-4    | this runbook authored   |

> Pop the next measurement row in when you run the script. Three
> consecutive rows in the "100–300 ms" band → bump to 13; three
> consecutive rows in the "> 500 ms" band → drop to 11.
