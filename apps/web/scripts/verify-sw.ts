// PWA-006 — Post-build validation of the generated service worker.
//
// Serwist writes `public/sw.js` during `next build`. This guard fails the build
// (exit 1) if the SW is missing, suspiciously small, or not parseable as
// JavaScript — catching a broken `swSrc`/`swDest` wiring before it ships.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';

const MIN_BYTES = 1024;
const swPath = resolve(process.cwd(), 'public/sw.js');

// ENABLE_SW=0 (the same flag next.config.ts checks) intentionally disables
// serwist, so no public/sw.js is emitted — e.g. the E2E prod build, where the
// SW breaks headless hydration. Nothing to verify in that case; succeed quietly.
if (process.env.ENABLE_SW === '0') {
  console.log('[verify-sw] skipped — ENABLE_SW=0 (service worker intentionally disabled)');
  process.exit(0);
}

if (!existsSync(swPath)) {
  console.error(`[verify-sw] public/sw.js is missing (looked in ${swPath})`);
  process.exit(1);
}

const { size } = statSync(swPath);
if (size < MIN_BYTES) {
  console.error(`[verify-sw] public/sw.js is too small (${size} bytes, expected >= ${MIN_BYTES})`);
  process.exit(1);
}

const code = readFileSync(swPath, 'utf8');
try {
  // Parse-only: constructing a vm.Script compiles the source without executing
  // it, so SW-only globals (self, importScripts) are never referenced.
  new vm.Script(code, { filename: 'sw.js' });
} catch (error) {
  console.error('[verify-sw] public/sw.js does not parse as JavaScript:', error);
  process.exit(1);
}

console.log(`[verify-sw] OK — public/sw.js: ${size} bytes, parses as JavaScript`);
