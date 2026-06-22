// PWA-006 — Validation of the service-worker SOURCE (Next 16 / Turbopack).
//
// Under @serwist/turbopack there is no static `public/sw.js` artifact: the SW is
// compiled on demand by the Route Handler at `src/app/serwist/[path]/route.ts`.
// Because that route is `force-static` with `generateStaticParams`, `next build`
// already bundles `src/sw.ts` with esbuild and FAILS the build if it cannot — so
// the real compile check is built in. This guard adds a fast, resolution-free
// sanity check (run as `build:sw` and `postbuild`) that the two SW files exist
// and that `src/sw.ts` is syntactically valid TypeScript, catching an obviously
// broken worker source early with a clear message.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { transform } from 'esbuild';

const MIN_BYTES = 512;
const swSrc = resolve(process.cwd(), 'src/sw.ts');
const routeFile = resolve(process.cwd(), 'src/app/serwist/[path]/route.ts');

// ENABLE_SW=0 (the same flag layout.tsx checks) intentionally disables service
// worker registration — e.g. the E2E prod build, where the SW breaks headless
// hydration. The source still needs to be valid, so we keep checking it; only
// the runtime is disabled. Nothing here depends on ENABLE_SW.

for (const [label, p] of [
  ['src/sw.ts', swSrc],
  ['serwist route handler (src/app/serwist/[path]/route.ts)', routeFile],
] as const) {
  if (!existsSync(p)) {
    console.error(`[verify-sw] ${label} is missing (looked in ${p})`);
    process.exit(1);
  }
}

const source = readFileSync(swSrc, 'utf8');
if (Buffer.byteLength(source, 'utf8') < MIN_BYTES) {
  console.error(`[verify-sw] src/sw.ts is suspiciously small (${source.length} bytes)`);
  process.exit(1);
}

try {
  // Syntax-only: `transform` compiles the TS without resolving imports, so it
  // never needs the SW-only globals or the path aliases (those are validated by
  // the real esbuild bundle during `next build`).
  await transform(source, { loader: 'ts', format: 'esm', target: 'es2022' });
} catch (error) {
  console.error('[verify-sw] src/sw.ts does not compile as TypeScript:', error);
  process.exit(1);
}

console.log('[verify-sw] OK — src/sw.ts compiles and the serwist route handler is present');
