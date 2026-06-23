import { createSerwistRoute } from '@serwist/turbopack';

// PWA-002 — Service worker served by a Route Handler (Next 16 / Turbopack).
//
// Under Turbopack, Serwist no longer runs as a webpack plugin and there is no
// static `public/sw.js`. This handler bundles `src/sw.ts` with esbuild on
// demand, injecting the precache manifest at the default `self.__SW_MANIFEST`
// point, and serves it from `/serwist/sw.js` (plus its sourcemap). The handler
// sets `Service-Worker-Allowed: /` so the worker registered from this sub-path
// can still control the whole origin — see `Providers.tsx` (<SerwistProvider
// swUrl="/serwist/sw.js" options={{ scope: '/' }}>).
//
// `dynamic = 'force-static'` + `generateStaticParams` means the worker is
// compiled at build time (a broken `src/sw.ts` therefore fails `next build`),
// and rebuilt on source change in dev (`rebuildOnChange`, the default). Default
// glob patterns precache `.next/static/**` and `public/**` (so `/offline.html`,
// the manifest and icons are covered) — matching the previous @serwist/next
// behaviour without an explicit `additionalPrecacheEntries` list.
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  swSrc: 'src/sw.ts',
  // Use the native esbuild binary everywhere except Windows, which falls back to
  // esbuild-wasm (the Serwist default). Both are installed as devDependencies.
  useNativeEsbuild: process.platform !== 'win32',
});
