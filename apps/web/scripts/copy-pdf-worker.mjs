// Copies the pdf.js worker out of node_modules into public/ so the browser can
// fetch it as a static asset. The InlineSignPanel client component points
// GlobalWorkerOptions.workerSrc at '/pdf-worker/pdf.worker.min.mjs'.
//
// Why a copy instead of `new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url)`:
// pdfjs-dist is in next.config's serverExternalPackages (for the server-side PDF
// rasterizer), so the client webpack bundle can't resolve the worker subpath as
// an asset (it errors with "ESM packages need to be imported"). Serving the worker
// as a static file sidesteps bundler resolution entirely. Copying from node_modules
// on every dev/build keeps the worker version locked to the installed pdfjs-dist
// (main lib + worker MUST be the same version), with no committed binary to drift.
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pkgRoot = dirname(require.resolve('pdfjs-dist/package.json'));
const src = join(pkgRoot, 'build', 'pdf.worker.min.mjs');

const here = dirname(fileURLToPath(import.meta.url));
const destDir = join(here, '..', 'public', 'pdf-worker');
mkdirSync(destDir, { recursive: true });
const dest = join(destDir, 'pdf.worker.min.mjs');

copyFileSync(src, dest);
console.log(`[copy-pdf-worker] ${src} -> ${dest}`);
