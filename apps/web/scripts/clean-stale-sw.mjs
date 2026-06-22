// Remove stale pre-Next16 service-worker artifacts from `public/`.
//
// Before the Next 16 / Turbopack migration the SW was built by `@serwist/next`
// (webpack) and written to `public/sw.js`. Under `@serwist/turbopack` the worker
// is served on demand from `/serwist/sw.js` (see `src/app/serwist/[path]/route.ts`)
// and is NEVER written to `public/`. A leftover `public/sw.js` is still served at
// `/sw.js`, and any browser that registered `/sw.js` pre-migration keeps being
// controlled by that obsolete worker — which intercepts every `/api/*` request and
// returns HTML 404s (manifesting as `ApiError: http_error` everywhere). This script
// deletes those leftovers so `/sw.js` 404s and the stale registration self-evicts,
// letting the correct `/serwist/sw.js` take over.
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const publicDir = new URL('../public/', import.meta.url).pathname;

const exact = ['sw.js', 'sw.js.map'];
const patterns = [/^workbox-.*\.js(\.map)?$/, /^swe-worker-.*\.js$/];

let removed = 0;
for (const name of exact) {
  const p = join(publicDir, name);
  if (existsSync(p)) {
    rmSync(p, { force: true });
    removed++;
  }
}
if (existsSync(publicDir)) {
  for (const name of readdirSync(publicDir)) {
    if (patterns.some((re) => re.test(name))) {
      rmSync(join(publicDir, name), { force: true });
      removed++;
    }
  }
}

if (removed > 0) {
  console.log(`[clean-stale-sw] removed ${removed} obsolete service-worker artifact(s) from public/`);
}
