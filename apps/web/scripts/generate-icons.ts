// PWA-001 — generate the PWA icon + screenshot asset set from the source SVG.
//
// Run with: pnpm --filter @ga10/web tsx scripts/generate-icons.ts
//
// Produces, under public/icons/:
//   icon-192.png            (any)        — re-rendered crisp
//   icon-256.png            (any)
//   icon-384.png            (any)
//   icon-512.png            (any)
//   icon-512-maskable.png   (maskable)   — 20% safe-zone padding on a solid bg
//   screenshot-mobile.png   (narrow)     — 1080x1920 branded placeholder
//   screenshot-desktop.png  (wide)       — 1920x1080 branded placeholder
//
// `sharp` rasterises the SVG. Icons keep the brand square; the maskable variant
// pads the glyph so Android's circular/squircle mask never clips it.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, '..', 'public');
const iconsDir = join(publicDir, 'icons');
const sourceSvg = join(publicDir, 'favicon.svg');

const BRAND_BG = '#2563eb';
const ANY_SIZES = [192, 256, 384, 512] as const;
const MASKABLE_SIZE = 512;
const MASKABLE_SAFE_RATIO = 0.8; // glyph occupies 80% — 10% padding each side

async function renderAnyIcon(size: number): Promise<void> {
  const out = join(iconsDir, `icon-${size}.png`);
  await sharp(sourceSvg, { density: 384 })
    .resize(size, size, { fit: 'contain', background: BRAND_BG })
    .png()
    .toFile(out);
  console.log(`  ✓ icon-${size}.png`);
}

async function renderMaskableIcon(): Promise<void> {
  const inner = Math.round(MASKABLE_SIZE * MASKABLE_SAFE_RATIO);
  const pad = Math.round((MASKABLE_SIZE - inner) / 2);
  const glyph = await sharp(sourceSvg, { density: 384 })
    .resize(inner, inner, { fit: 'contain', background: BRAND_BG })
    .png()
    .toBuffer();
  const out = join(iconsDir, `icon-${MASKABLE_SIZE}-maskable.png`);
  await sharp({
    create: {
      width: MASKABLE_SIZE,
      height: MASKABLE_SIZE,
      channels: 4,
      background: BRAND_BG,
    },
  })
    .composite([{ input: glyph, top: pad, left: pad }])
    .png()
    .toFile(out);
  console.log('  ✓ icon-512-maskable.png');
}

async function renderScreenshot(name: string, width: number, height: number): Promise<void> {
  const glyphSize = Math.round(Math.min(width, height) * 0.35);
  const glyph = await sharp(sourceSvg, { density: 384 })
    .resize(glyphSize, glyphSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  const out = join(iconsDir, name);
  await sharp({
    create: { width, height, channels: 4, background: '#f8fafc' },
  })
    .composite([
      {
        input: glyph,
        top: Math.round((height - glyphSize) / 2),
        left: Math.round((width - glyphSize) / 2),
      },
    ])
    .png()
    .toFile(out);
  console.log(`  ✓ ${name}`);
}

async function main(): Promise<void> {
  if (!existsSync(sourceSvg)) {
    throw new Error(`generate-icons: source SVG not found at ${sourceSvg}`);
  }
  if (!existsSync(iconsDir)) mkdirSync(iconsDir, { recursive: true });
  // Touch the source so a corrupt/empty SVG fails loudly before sharp runs.
  if (readFileSync(sourceSvg).byteLength === 0) {
    throw new Error('generate-icons: source SVG is empty');
  }

  console.log('Generating PWA icons from', sourceSvg);
  for (const size of ANY_SIZES) await renderAnyIcon(size);
  await renderMaskableIcon();
  await renderScreenshot('screenshot-mobile.png', 1080, 1920);
  await renderScreenshot('screenshot-desktop.png', 1920, 1080);
  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
