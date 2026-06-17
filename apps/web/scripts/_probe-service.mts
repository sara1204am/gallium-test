// Throwaway: run the REAL service path recognizeImageToSpec (coerce +
// normalizeBlockIds + prompt logging) with a fake ctx, to catch any runtime
// failure the isolated coercion probe missed.
// Run: pnpm exec dotenv -e ../../.env -- tsx scripts/_probe-service.mts
import { createCanvas } from '@napi-rs/canvas';
import { recognizeImageToSpec } from '@/server/services/report-import.service';

const W = 794, H = 1123;
const c = createCanvas(W, H);
const g = c.getContext('2d');
g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
g.fillStyle = '#111'; g.font = 'bold 34px sans-serif'; g.fillText('ACME CORP', 48, 80);
g.font = '18px sans-serif'; g.fillText('Invoice #2026-042', 48, 120);
g.font = 'bold 16px sans-serif'; g.fillText('Description', 64, 352); g.fillText('Amount', 600, 352);
g.font = '15px sans-serif';
for (let i = 0; i < 4; i++) { const y = 392 + i * 40; g.fillText(`Service ${i + 1}`, 64, y); g.fillText(`$${(i + 1) * 100}`, 600, y); }
const b64 = c.toBuffer('image/png').toString('base64');

const ctx = {
  prisma: { ai_prompt_log: { create: () => Promise.resolve() } },
  user: { id: 'u1', officeIds: ['o1'] },
  logger: { warn: (...a: unknown[]) => console.log('logger.warn', ...a), error: (...a: unknown[]) => console.log('logger.error', ...a) },
} as never;

try {
  const out = await recognizeImageToSpec(ctx, b64, 'image/png');
  console.log('>>> recognizeImageToSpec OK. blocks:', out.spec.pages.flatMap((p) => p.blocks).length, '| ids:', out.spec.pages.flatMap((p) => p.blocks).map((b) => b.id).join(','));
} catch (err) {
  console.error('>>> recognizeImageToSpec THREW:', err instanceof Error ? `${err.name}: ${err.message}` : err);
  // @ts-expect-error inspect HttpError details
  if (err?.details) console.error('details:', JSON.stringify(err.details, null, 2));
}
